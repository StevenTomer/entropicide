"""Saved links: a starred folder is a menu on the toolbar, and folders can have icons."""
from conftest import H

SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'


def test_folders_can_be_starred_and_have_icons(user_client):
    ann = user_client("ann")
    folder = ann.post("/api/links", json={"name": "Bills", "folder": True, "starred": True}, headers=H).get_json()
    assert folder["folder"] and folder["starred"]
    ann.post("/api/links", json={"url": "https://example.com/power", "name": "Power", "parent_id": folder["id"]}, headers=H)
    assert ann.patch(f"/api/links/{folder['id']}", json={"starred": False}, headers=H).get_json()["starred"] is False
    r = ann.put(f"/api/links/{folder['id']}/icon", json={"svg": SVG}, headers=H)
    assert r.status_code == 200 and r.get_json()["icon_version"]
    assert ann.get(f"/api/links/{folder['id']}/icon.svg").status_code == 200
