"""The file cabinet: folders, papers filed in more than one (as hard links), notes filed beside
them, sharing folders, renewal reminders, scanning pages to a PDF."""
import io
import re

from conftest import H


def data(client):
    return client.get("/api/data").get_json()


def folder(client, name, parent=None):
    return client.post("/api/cabinet/folders", json={"name": name, "parent_id": parent}, headers=H).get_json()["id"]


def paper(client, **fields):
    return client.post("/api/papers", json=fields, headers=H).get_json()


def family(user_client):
    """Ann's group Family, with Bob an editor and Cat a viewer; Dan's outside it."""
    ann, bob, cat, dan = (user_client(n) for n in ("ann", "bob", "cat", "dan"))
    gid = ann.post("/api/groups", json={"name": "Family"}, headers=H).get_json()["groups"][0]["id"]
    for who, role in (("bob", "editor"), ("cat", "viewer")):
        ann.post(f"/api/groups/{gid}/invites", json={"username": who, "role": role}, headers=H)
    for c in (bob, cat):
        c.post(f"/api/invites/{c.get('/api/groups').get_json()['invites'][0]['id']}/accept", headers=H)
    return ann, bob, cat, dan, gid


def test_a_paper_in_two_folders(user_client):
    ann = user_client("ann")
    car, house = folder(ann, "Car"), folder(ann, "House")
    honda, insurance = folder(ann, "Honda", car), folder(ann, "Insurance", house)
    p = paper(ann, title="Car insurance", from_whom="State Farm", doc_date="2026-03-01", folders=[honda, insurance], tags=["insurance"])
    assert sorted(p["folders"]) == sorted([honda, insurance]) and p["tags"] == ["insurance"]
    assert [x["title"] for x in data(ann)["papers"]] == ["Car insurance"]  # (one paper, filed twice)
    # Unfiled from one: still in the other. From both: unfiled, not gone.
    ann.patch(f"/api/papers/{p['id']}", json={"folders": [insurance]}, headers=H)
    assert data(ann)["papers"][0]["folders"] == [insurance]
    ann.patch(f"/api/papers/{p['id']}", json={"folders": []}, headers=H)
    assert data(ann)["papers"][0]["folders"] == []
    # A folder going takes its links, and the folders in it, not what was filed.
    ann.patch(f"/api/papers/{p['id']}", json={"folders": [honda]}, headers=H)
    ann.delete(f"/api/cabinet/folders/{car}", headers=H)
    d = data(ann)
    assert d["papers"][0]["folders"] == [] and {f["name"] for f in d["cabinet_folders"]} == {"House", "Insurance"}
    # A folder can't go inside itself.
    assert ann.patch(f"/api/cabinet/folders/{house}", json={"parent_id": insurance}, headers=H).status_code == 400
    # The trash, and back.
    ann.patch(f"/api/papers/{p['id']}", json={"deleted": True}, headers=H)
    assert data(ann)["papers"] == [] and [x["id"] for x in ann.get("/api/trash").get_json()["papers"]] == [p["id"]]
    ann.patch(f"/api/papers/{p['id']}", json={"deleted": False}, headers=H)
    assert [x["id"] for x in data(ann)["papers"]] == [p["id"]]


def test_notes_and_entries_filed_beside_papers(user_client):
    ann = user_client("ann")
    car = folder(ann, "Car")
    note = ann.post("/api/notes", json={"title": "What the agent said"}, headers=H).get_json()["id"]
    j = ann.post("/api/journals", json={"name": "Diary"}, headers=H).get_json()["id"]
    entry = ann.post("/api/notes", json={"title": "The accident", "journal_id": j}, headers=H).get_json()["id"]
    for n in (note, entry):
        assert ann.put(f"/api/documents/{n}/folders", json={"folders": [car]}, headers=H).get_json()["folders"] == [car]
    assert {n["title"]: n["folders"] for n in data(ann)["notes"]} == {"What the agent said": [car], "The accident": [car]}
    task = ann.post("/api/tasks", json={"title": "Call the agent"}, headers=H).get_json()["id"]
    assert ann.put(f"/api/documents/{task}/folders", json={"folders": [car]}, headers=H).status_code == 400


def test_sharing_a_folder(user_client):
    ann, bob, cat, dan, gid = family(user_client)
    house, mine = folder(ann, "House"), folder(ann, "Ann's own")
    deeds = folder(ann, "Deeds", house)
    p = paper(ann, title="House deed", folders=[deeds, mine])
    private_note = ann.post("/api/notes", json={"title": "Private"}, headers=H).get_json()["id"]
    ann.put(f"/api/documents/{private_note}/folders", json={"folders": [deeds]}, headers=H)
    assert data(bob)["papers"] == [] and data(bob)["cabinet_folders"] == []
    # Sharing a folder shares it and its folders, and what's filed in them.
    ann.patch(f"/api/cabinet/folders/{house}", json={"group_id": gid}, headers=H)
    d = data(bob)
    assert {f["name"] for f in d["cabinet_folders"]} == {"House", "Deeds"}
    assert [x["title"] for x in d["papers"]] == ["House deed"] and d["papers"][0]["folders"] == [deeds]  # (not Ann's own)
    assert "Private" not in [n["title"] for n in d["notes"]]  # (filing a note doesn't share it)
    # A new folder in a shared folder is shared too.
    bob_folder = folder(bob, "Bob's", house)
    assert bob_folder in [f["id"] for f in data(ann)["cabinet_folders"]]
    # Bob (an editor) changes it and files it; Cat (a viewer) only looks; Dan can't see it.
    assert bob.patch(f"/api/papers/{p['id']}", json={"from_whom": "County"}, headers=H).status_code == 200
    bob.patch(f"/api/papers/{p['id']}", json={"folders": [deeds, bob_folder]}, headers=H)
    assert sorted(data(ann)["papers"][0]["folders"]) == sorted([deeds, mine, bob_folder])  # (Ann's own link kept)
    assert cat.patch(f"/api/papers/{p['id']}", json={"title": "X"}, headers=H).status_code == 403
    assert dan.patch(f"/api/papers/{p['id']}", json={"title": "X"}, headers=H).status_code == 404
    # Only Ann puts it in the trash; only Ann shares the folder.
    assert bob.patch(f"/api/papers/{p['id']}", json={"deleted": True}, headers=H).status_code == 400
    assert bob.patch(f"/api/cabinet/folders/{house}", json={"group_id": None}, headers=H).status_code == 400
    # Its files, through the shared folder.
    r = ann.post(f"/api/papers/{p['id']}/attachments", data={"file": (io.BytesIO(b"%PDF-1.4 deed"), "deed.pdf")},
                 headers=H, content_type="multipart/form-data")
    fid = r.get_json()["attachments"][0]["id"]
    assert bob.get(f"/api/attachments/{fid}").status_code == 200 and dan.get(f"/api/attachments/{fid}").status_code == 404


def test_any_folder_can_be_shared_and_moved(user_client):
    ann, bob, cat, dan, gid = family(user_client)
    house = folder(ann, "House")
    deeds, repairs = folder(ann, "Deeds", house), folder(ann, "Repairs", house)
    old = folder(ann, "2019", deeds)
    # A folder inside another is shared on its own (with the folders in it): Bob sees it at the top.
    assert ann.patch(f"/api/cabinet/folders/{deeds}", json={"group_id": gid}, headers=H).status_code == 200
    seen = {f["name"]: f for f in data(bob)["cabinet_folders"]}
    assert set(seen) == {"Deeds", "2019"} and seen["Deeds"]["parent_id"] == house  # (a parent Bob doesn't see)
    # Only whoever made it shares it, even an editor can't.
    assert bob.patch(f"/api/cabinet/folders/{old}", json={"group_id": None}, headers=H).status_code == 400
    # Renamed and moved to the top (by Bob, an editor): it keeps its sharing.
    assert bob.patch(f"/api/cabinet/folders/{deeds}", json={"name": "Deeds and titles", "parent_id": None}, headers=H).status_code == 200
    f = {x["id"]: x for x in data(ann)["cabinet_folders"]}
    assert f[deeds]["name"] == "Deeds and titles" and f[deeds]["parent_id"] is None and f[deeds]["group_id"] == gid
    # Moved into Ann's private folder, it keeps its own sharing; into a shared one, takes that one's.
    ann.patch(f"/api/cabinet/folders/{deeds}", json={"parent_id": repairs}, headers=H)
    assert {x["id"]: x for x in data(ann)["cabinet_folders"]}[old]["group_id"] == gid
    ann.patch(f"/api/cabinet/folders/{deeds}", json={"parent_id": None}, headers=H)
    ann.patch(f"/api/cabinet/folders/{repairs}", json={"parent_id": deeds}, headers=H)
    assert repairs in [x["id"] for x in data(bob)["cabinet_folders"]]
    # Cat (a viewer) and Dan can't move or rename it.
    assert cat.patch(f"/api/cabinet/folders/{deeds}", json={"name": "X"}, headers=H).status_code == 403
    assert dan.patch(f"/api/cabinet/folders/{deeds}", json={"name": "X"}, headers=H).status_code == 404


def test_a_renewal_reminder(user_client):
    ann = user_client("ann")
    tasks = lambda: [(t["title"], t["due_date"], t["start_date"], t["state"]) for t in data(ann)["tasks"]]  # noqa: E731
    p = paper(ann, title="Passport", renews_on="2099-06-30", remind_days=60)
    assert tasks() == [("Renew: Passport", "2099-06-30", "2099-05-01", "scheduled")]
    ann.patch(f"/api/papers/{p['id']}", json={"renews_on": "2099-07-31", "title": "Ann's passport"}, headers=H)
    assert tasks() == [("Renew: Ann's passport", "2099-07-31", "2099-06-01", "scheduled")]
    ann.patch(f"/api/papers/{p['id']}", json={"renews_on": None}, headers=H)
    assert tasks() == []
    # Soon: in the Queue at once; done stays done until the date changes.
    p = paper(ann, title="Insurance", renews_on="2026-01-01", remind_days=30)
    t = data(ann)["tasks"][0]
    assert t["state"] == "next"
    ann.patch(f"/api/tasks/{t['id']}", json={"completed": True}, headers=H)
    ann.patch(f"/api/papers/{p['id']}", json={"from_whom": "Geico"}, headers=H)
    assert tasks() == []
    ann.patch(f"/api/papers/{p['id']}", json={"renews_on": "2027-01-01"}, headers=H)
    assert [x[0] for x in tasks()] == ["Renew: Insurance"]


def jpeg(width, height):
    """Just enough of a JPEG for its size to be read: SOI, a baseline SOF, EOI."""
    sof = bytes([0xFF, 0xC0, 0, 17, 8]) + height.to_bytes(2, "big") + width.to_bytes(2, "big") + bytes([3]) + bytes(9)
    return b"\xff\xd8" + sof + b"\xff\xd9"


def test_scanning_pages_to_a_pdf(user_client):
    ann = user_client("ann")
    p = paper(ann, title="Tax return")
    r = ann.post(f"/api/papers/{p['id']}/scan", data={"page": [(io.BytesIO(jpeg(1200, 1600)), "1.jpg"), (io.BytesIO(jpeg(1600, 1200)), "2.jpg")]},
                 headers=H, content_type="multipart/form-data")
    files = r.get_json()["attachments"]
    assert r.status_code == 201 and files[0]["mime"] == "application/pdf" and files[0]["name"].startswith("Scan ")
    pdf = ann.get(f"/api/attachments/{files[0]['id']}").get_data()
    assert pdf.startswith(b"%PDF-1.4") and b"/Count 2" in pdf and b"/DCTDecode" in pdf
    assert b"/MediaBox [0 0 612 816]" in pdf and b"/MediaBox [0 0 612 459]" in pdf
    # The cross-reference table points at each object.
    xref = int(re.search(rb"startxref\n(\d+)", pdf)[1])
    offsets = [int(x) for x in re.findall(rb"(\d{10}) 00000 n", pdf[xref:])]
    assert all(pdf[o:].startswith(f"{i} 0 obj".encode()) for i, o in enumerate(offsets, 1))
    bad = ann.post(f"/api/papers/{p['id']}/scan", data={"page": (io.BytesIO(b"not a jpeg"), "x.jpg")},
                   headers=H, content_type="multipart/form-data")
    assert bad.status_code == 400


def test_shared_to_the_cabinet(app, user_client):
    ann = user_client("ann")
    ann.patch("/api/me/settings", json={"share_to": "cabinet"}, headers=H)
    r = ann.post("/share", data={"title": "Warranty", "files": (io.BytesIO(b"%PDF-1.4 w"), "warranty.pdf", "application/pdf")},
                 content_type="multipart/form-data")
    assert r.status_code == 302 and "shared_paper=" in r.headers["Location"]
    p = data(ann)["papers"][0]
    assert (p["title"], p["folders"], [f["name"] for f in p["attachments"]]) == ("Warranty", [], ["warranty.pdf"])
    # And from the Inbox (Ask each time): a task, with its file, becomes a paper.
    t = ann.post("/api/tasks", json={"title": "Receipt", "state": "inbox"}, headers=H).get_json()["id"]
    r = ann.post(f"/api/documents/{t}/convert", json={"to": "paper"}, headers=H)
    assert r.status_code == 201 and r.get_json()["title"] == "Receipt" and "folders" in r.get_json()
    assert ann.post(f"/api/documents/{p['id']}/convert", json={"to": "task"}, headers=H).status_code == 400


def test_papers_related_to_inventory_things(user_client):
    ann, bob = user_client("ann"), user_client("bob")
    inv = ann.post("/api/inventories", json={"name": "House", "kind": "home"}, headers=H).get_json()["id"]
    dishwasher = ann.post("/api/items", json={"name": "Dishwasher", "inventory_id": inv}, headers=H).get_json()["id"]
    ladder = ann.post("/api/items", json={"name": "Ladder", "inventory_id": inv}, headers=H).get_json()["id"]
    manual = paper(ann, title="Dishwasher manual", items=[dishwasher])
    assert [(r["kind"], r["title"]) for r in manual["related"]] == [("item", "Dishwasher")]
    # Both ways: the thing lists its papers.
    items = {i["name"]: i for i in data(ann)["items"]}
    assert [(r["kind"], r["title"]) for r in items["Dishwasher"]["related"]] == [("paper", "Dishwasher manual")]
    # Changed, and taken off.
    r = ann.patch(f"/api/papers/{manual['id']}", json={"items": [dishwasher, ladder]}, headers=H).get_json()
    assert sorted(x["title"] for x in r["related"]) == ["Dishwasher", "Ladder"]
    assert ann.patch(f"/api/papers/{manual['id']}", json={"items": []}, headers=H).get_json()["related"] == []
    # Only things (that you can see).
    task = ann.post("/api/tasks", json={"title": "Fix it"}, headers=H).get_json()["id"]
    assert ann.patch(f"/api/papers/{manual['id']}", json={"items": [task]}, headers=H).status_code == 400
    theirs = paper(bob, title="Bob's")
    assert bob.patch(f"/api/papers/{theirs['id']}", json={"items": [dishwasher]}, headers=H).status_code == 404
    # A thing's own changes (its related tasks) leave its papers alone.
    ann.patch(f"/api/papers/{manual['id']}", json={"items": [dishwasher]}, headers=H)
    ann.patch(f"/api/items/{dishwasher}", json={"related": []}, headers=H)
    assert [r["title"] for r in {i["name"]: i for i in data(ann)["items"]}["Dishwasher"]["related"]] == ["Dishwasher manual"]


def test_tasks_about_a_paper(user_client):
    ann, bob, cat, dan, gid = family(user_client)
    task = lambda c, title: c.post("/api/tasks", json={"title": title}, headers=H).get_json()["id"]  # noqa: E731
    related = lambda c, tid: next(t for t in data(c)["tasks"] if t["id"] == tid)["related"]  # noqa: E731
    house = folder(ann, "House")
    p = paper(ann, title="Roof warranty", folders=[house])
    call, fix = task(ann, "Call the roofer"), task(ann, "Fix the gutter")
    # Linked from the paper: both ways (the task lists it, kind paper).
    r = ann.patch(f"/api/papers/{p['id']}", json={"tasks": [call, fix]}, headers=H).get_json()
    assert sorted(x["id"] for x in r["related"] if x["kind"] == "task") == sorted([call, fix])
    assert [(x["id"], x["kind"]) for x in related(ann, call)] == [(p["id"], "paper")]
    # A task's own Related to (tasks and projects) leaves its papers alone.
    ann.patch(f"/api/tasks/{call}", json={"related": [fix]}, headers=H)
    assert {x["kind"] for x in related(ann, call)} == {"paper", "task"}
    # Only tasks and projects.
    assert ann.patch(f"/api/papers/{p['id']}", json={"tasks": [p["id"]]}, headers=H).status_code == 400
    # Shared through its folder: Bob (an editor) links his own task (he gives only what he sees:
    # Ann's links stay); Ann's later change keeps his (she doesn't see it either).
    ann.patch(f"/api/cabinet/folders/{house}", json={"group_id": gid}, headers=H)
    bobs = task(bob, "Bob checks the attic")
    assert bob.patch(f"/api/papers/{p['id']}", json={"tasks": [bobs]}, headers=H).status_code == 200
    assert [x["id"] for x in related(bob, bobs)] == [p["id"]]
    assert {x["id"] for x in data(ann)["papers"][0]["related"]} == {call, fix}
    ann.patch(f"/api/papers/{p['id']}", json={"tasks": [call]}, headers=H)
    assert [x["id"] for x in related(bob, bobs)] == [p["id"]]
    assert {x["id"] for x in data(ann)["papers"][0]["related"]} == {call}
    # Cat only looks; Dan can't.
    assert cat.patch(f"/api/papers/{p['id']}", json={"tasks": []}, headers=H).status_code == 403
    assert dan.patch(f"/api/papers/{p['id']}", json={"tasks": []}, headers=H).status_code == 404


def test_starred_papers_are_each_ones_own(user_client):
    ann, bob, cat, dan, gid = family(user_client)
    house = folder(ann, "House")
    ann.patch(f"/api/cabinet/folders/{house}", json={"group_id": gid}, headers=H)
    p = paper(ann, title="Deed", folders=[house])
    assert p["starred"] is False
    # Cat only looks, but stars it for herself; Ann's isn't starred.
    r = cat.put(f"/api/papers/{p['id']}/star", json={"starred": True}, headers=H)
    assert r.status_code == 200 and r.get_json()["starred"] is True
    assert data(cat)["papers"][0]["starred"] is True and data(ann)["papers"][0]["starred"] is False
    cat.put(f"/api/papers/{p['id']}/star", json={"starred": False}, headers=H)
    assert data(cat)["papers"][0]["starred"] is False
    assert dan.put(f"/api/papers/{p['id']}/star", json={"starred": True}, headers=H).status_code == 404


def test_a_papers_citation(user_client):
    ann = user_client("ann")
    p = paper(ann, title="Roofing basics", citation="  Smith, J. (2020). Roofing Basics. Acme Press. ")
    assert p["citation"] == "Smith, J. (2020). Roofing Basics. Acme Press."
    ann.patch(f"/api/papers/{p['id']}", json={"citation": ""}, headers=H)
    assert data(ann)["papers"][0]["citation"] == ""


def test_notes_about_a_paper(user_client):
    ann, bob, cat, dan, gid = family(user_client)
    house = folder(ann, "House")
    ann.patch(f"/api/cabinet/folders/{house}", json={"group_id": gid}, headers=H)
    p = paper(ann, title="Roof warranty", folders=[house])
    note = lambda c, **f: c.post("/api/notes", json=f, headers=H).get_json()  # noqa: E731
    papers_of = lambda c, nid: [r["id"] for r in next(n for n in data(c)["notes"] if n["id"] == nid)["related"] if r["kind"] == "paper"]  # noqa: E731
    # A note made about it, and one linked after.
    n1 = note(ann, title="Reading notes", papers=[p["id"]])
    assert papers_of(ann, n1["id"]) == [p["id"]]
    t = ann.post("/api/tasks", json={"title": "Call roofer"}, headers=H).get_json()["id"]
    # The note's own Related to (tasks) leaves its documents alone.
    ann.patch(f"/api/notes/{n1['id']}", json={"related": [t]}, headers=H)
    assert papers_of(ann, n1["id"]) == [p["id"]]
    # Bob's private note about the shared paper: his alone (Ann doesn't get the note).
    n2 = note(bob, title="Bob's thoughts", papers=[p["id"]])
    assert papers_of(bob, n2["id"]) == [p["id"]] and n2["id"] not in [n["id"] for n in data(ann)["notes"]]
    # Dan can't link it (he doesn't see it); unlinking works.
    assert dan.post("/api/notes", json={"title": "x", "papers": [p["id"]]}, headers=H).status_code in (400, 404)
    ann.patch(f"/api/notes/{n1['id']}", json={"papers": []}, headers=H)
    assert papers_of(ann, n1["id"]) == []
    assert ann.patch(f"/api/notes/{n1['id']}", json={"papers": [t]}, headers=H).status_code == 400
