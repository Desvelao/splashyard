"""Fills the name of the app and its addresses, from app.json, into the documentation."""

import json
import os
import re
from pathlib import Path

from mkdocs.exceptions import PluginError
from mkdocs.plugins import event_priority

APP = json.loads((Path(__file__).parents[2] / "app.json").read_text("utf8"))
VALUES = {
    "APP_ID": APP["id"],
    "APP_NAME": APP["name"],
    "REPOSITORY": APP["repository"],
    "DOCS": APP["docs"],
}


# Before mike, which adds the version to the address.
@event_priority(100)
def on_config(config):
    config.site_name = APP["name"]
    config.site_description = APP["description"]
    config.repo_url = APP["repository"]
    config.repo_name = "GitHub"
    # Only when published: while serving, the pages are at the root.
    if os.environ.get("MIKE_DOCS_VERSION"):
        config.site_url = APP["docs"].rstrip("/") + "/"
    return config


def on_page_markdown(markdown, page, **_):
    def value(match):
        key = match[1]
        if key not in VALUES:
            raise PluginError(f"{page.file.src_uri}: there is no value for @{key}@")
        return VALUES[key]

    # \@KEY@ shows the placeholder itself.
    return re.sub(r"(?<!\\)@([A-Z_]+)@", value, markdown).replace("\\@", "@")
