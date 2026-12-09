from __future__ import annotations

import re

COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)

class TokenizerComments:
    def parse_comment(self, i: int, report: bool = True) -> int:
        match = COMMENT_RE.match(self.rawdata, i)
        if match is None:
            return -1
        if report:
            body = match.group(0)[4:]
            for ending in ("--!>", "-->", "->", ">"):
                if body.endswith(ending):
                    self.handle_comment(body[: -len(ending)])
                    break
        return match.end()
