"""Writes syntaxes/def.tmLanguage.json. Edit this file, then run: python3 make_grammar.py"""
import json
import re
from pathlib import Path

# Languages the editor can color. def-phrase itself learns languages from
# `language NAME` lines, so any other declared language works too; its body just
# isn't colored until it is added here.
LANGUAGES = {  # flag word -> (VS Code grammar scope, VS Code language id)
    "html": ("text.html.basic", "html"),
    "css": ("source.css", "css"),
    "javascript": ("source.js", "javascript"),
    "rust": ("source.rust", "rust"),
    "js": ("source.js", "javascript"),
    "sql": ("source.sql", "sql"),
    "markdown": ("text.html.markdown", "markdown"),
    "json": ("source.json", "json"),
    "shell": ("source.shell", "shellscript"),
    "bash": ("source.shell", "shellscript"),
    "yaml": ("source.yaml", "yaml"),
    "toml": ("source.toml", "toml"),
}
MODIFIER = r"(?:[a-z]\w*)"  # a word in front of a definition: a modifier a file declares
HOOKS = r"(?:define|body|line|read|lines|done|command)"  # hook MOMENT under an entry
SIGNS = r"\p{Sm}⌊⌋⌈⌉"  # Unicode's signs of mathematics
RAISED = r"[\p{No}\p{Lm}]"  # small, above the line: `x²`, `xⁿ`
# The words of a library (say, repeat, is, two, ...) are colored by the extension from what the
# library itself says (semantic colors), so none is listed here.


def body_rule(name, scope):
    """NAME[flags] PATTERN: the indented body below is written in that language."""
    return {
        "name": f"meta.def.{name}.def",
        "begin": rf"^()({name})(\[[^\]]*\])?\s+(\S.*)$",  # no modifier in front: `render html page` is a call
        "beginCaptures": {
            "1": {"name": "storage.modifier.def"},
            "2": {"name": "storage.type.def.def"},
            "3": {"patterns": [{"include": "#bracket-flags"}]},
            "4": {"patterns": [{"include": "#pattern"}]},
        },
        "end": r"^(?=\S)",
        "patterns": [{"name": f"meta.embedded.block.{name}", "begin": r"^(?=[ \t])", "end": r"^(?=\S)",
                      "patterns": [{"include": scope}]}],
    }


# hook MOMENT: each part colored by itself; the deeper lines are C
ON_RULE = {
    "name": "meta.on.def",
    "begin": rf"^(\s+)(hook)\s+({HOOKS})\s*$",
    "beginCaptures": {
        "2": {"name": "storage.type.def.def"},
        "3": {"name": "keyword.control.def"},
    },
    "end": r"^(?=\1\S|\S)",
    "patterns": [{"name": "meta.embedded.block.c", "begin": r"^(?=[ \t])", "end": r"^(?=\S)",
                  "patterns": [{"include": "source.c"}]}],
}

# hook MOMENT NAME: def-phrase below that sets facts of NAME, like `WORD["has its name"] is "NAME"`
NAMED_HOOK_RULE = {
    "name": "meta.hook.named.def",
    "begin": rf"^(\s+)(hook)\s+({HOOKS})\s+([A-Z][A-Za-z0-9_]*)\s*$",
    "beginCaptures": {
        "2": {"name": "storage.type.def.def"},
        "3": {"name": "keyword.control.def"},
        "4": {"name": "variable.parameter.def"},
    },
    "end": r"^(?=\1\S|\S)",
    "patterns": [{"include": "#expression"}],
}

# words PATTERN: its names in capitals take the words in their places
WORDS_RULE = {
    "match": r"^(\s+)(words)\s+(.*)$",
    "captures": {
        "2": {"name": "storage.type.def.def"},
        "3": {"patterns": [{"name": "variable.parameter.def", "match": r"\b[A-Z][A-Z0-9_]*(?![A-Za-z0-9_])"},
                           {"name": "entity.name.function.def", "match": r"[^\sA-Z][\w.]*"}]},
    },
}


grammar = {
    "$schema": "https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json",
    "name": "def-phrase",
    "scopeName": "source.def",
    "patterns": [
        # a comment's lines are colored by the extension, which reads the --- or === under them;
        # the line of marks itself is one here
        {"match": r"^\s*(?:={3,}|-{3,})\s*$", "name": "comment.line.marks.def"},
        {"include": "#language-line"},
        *[{"include": f"#{name}-def"} for name in LANGUAGES],
        {"include": "#machine-def"},
        {"include": "#shared-c-block"},
        {"include": "#def"},
        {"include": "#title"},
        {"include": "#statement"},
        {"include": "#expression"},
    ],
    "repository": {
        # an entry (language NAME, modifier NAME, ...): its hooks open their own bodies
        "language-line": {
            "name": "meta.language.def",
            "begin": r"^(language|flag|modifier|statement|mistake)\s+(\S.*?)\s*$",
            "beginCaptures": {"1": {"name": "storage.type.def.def"}, "2": {"name": "storage.modifier.def"}},
            "end": r"^(?=\S)",
            "patterns": [
                {"include": "#on-line"},
                {"include": "#named-hook-line"},
                {"include": "#words-line"},
                {"include": "#language-fields"},
            ],
        },
        "on-line": ON_RULE,
        "named-hook-line": NAMED_HOOK_RULE,
        "words-line": WORDS_RULE,
        **{f"{name}-def": body_rule(name, scope) for name, (scope, _) in LANGUAGES.items()},

        # machine PHRASE: `given KINDS, gives KIND` lines (four spaces), each with a body in C below it
        "machine-def": {
            "name": "meta.machine.def",
            "begin": rf"^((?:{MODIFIER}\s+)*)(machine)(\[(?:[^\[\]]|\[[^\[\]]*\])*\])?\s+(.*)$",
            "beginCaptures": {
                "1": {"name": "storage.modifier.def"},
                "2": {"name": "storage.type.def.def"},
                "3": {"name": "keyword.other.def"},
                "4": {"patterns": [{"include": "#pattern"}]},
            },
            "end": r"^(?=\S)",
            "patterns": [
                {
                    "match": r"^( {4}|\t)(given)\b(.*)$",
                    "captures": {"2": {"name": "keyword.control.def"}, "3": {"patterns": [{"include": "#kinds"}]}},
                },
                {"name": "meta.embedded.block.c", "begin": r"^(?= {8}|\t\t)", "end": r"^(?! {8}|\t\t|\s*$)",
                 "patterns": [{"include": "source.c"}]},
                # answers int or float, answers and, answers + : what the compiler may work out itself
                {
                    "match": r"^( {4}|\t)(answers)\b(.*)$",
                    "captures": {"2": {"name": "keyword.control.def"}, "3": {"patterns": [
                        {"include": "#kinds"},
                        {"name": "keyword.operator.def", "match": r"[+-]|\b(?:and|not)\b"},
                        {"name": "variable.parameter.def", "match": r"\b[A-Z][A-Z0-9_]*(?![A-Za-z0-9_])"},
                    ]}},
                },
            ],
        },
        # C that the words of a library share
        "shared-c-block": {
            "name": "meta.shared-c.def",
            "begin": r"^(shared c)\s*$",
            "beginCaptures": {"1": {"name": "storage.type.def.def"}},
            "end": r"^(?=\S)",
            "patterns": [{"name": "meta.embedded.block.c", "begin": r"^(?=[ \t])", "end": r"^(?=\S)",
                          "patterns": [{"include": "source.c"}]}],
        },
        "kinds": {
            "patterns": [
                {"name": "keyword.control.def", "match": r"\b(?:gives)\b"},
                {"name": "storage.modifier.def", "match": r"\b(?:value|int|float|text|list|table|bool|range|stream|nothing)\b"},
                {"name": "keyword.other.def", "match": r"\bor\b"},
                {"name": "punctuation.separator.def", "match": r","},
            ]
        },

        # def ... : the indented body below is def-phrase (handled by the top-level patterns)
        "def": {
            "match": rf"^((?:{MODIFIER}\s+)*)(def)\s+(.*)$",
            "captures": {
                "1": {"name": "storage.modifier.def"},
                "2": {"name": "storage.type.def.def"},
                "3": {"patterns": [{"include": "#pattern"}]},
            },
        },

        # the flags in brackets of a word in another language: [ITEM is set]
        "bracket-flags": {
            "patterns": [
                {"name": "punctuation.section.brackets.def", "match": r"[\[\],]"},
                {"name": "storage.modifier.def", "match": r"[^\[\],\s]+"},
            ]
        },

        # the title over a part of a def: which there are, a library declares
        "title": {"match": r"^\s+([A-Z][a-z]+:)\s*$", "captures": {"1": {"name": "storage.type.def.def"}}},

        "language-fields": {
            "patterns": [{
                "match": r"^(\s+)(write|because)\b(.*)$",
                "captures": {
                    "2": {"name": "storage.type.def.def"},
                    "3": {"patterns": [{"include": "#expression"}]},
                },
            }],
        },

        "pattern": {
            "patterns": [
                {"name": "variable.parameter.def", "match": r"\b[A-Z][A-Z0-9_]*(?![A-Za-z0-9_])"},
                {"name": "variable.parameter.raised.def", "match": r"\p{Lm}+"},  # `NUMBERⁿ`
                {"name": "keyword.operator.def", "match": r"[^\w\s]+"},
                {"name": "entity.name.function.def", "match": r"[\w.]+"},
            ]
        },

        "statement": {
            "patterns": [
                {
                    "begin": r"^(resources)\s*$",
                    "beginCaptures": {"1": {"name": "keyword.control.import.def"}},
                    "end": r"^(?=\S)",
                    "patterns": [
                        {
                            "match": r"^\s+(?:(.+?)\s+(from)\s+)?(\S+)(?:\s+(as)\s+(\S+))?\s*$",
                            "captures": {"1": {"name": "variable.other.def"}, "2": {"name": "keyword.control.import.def"},
                                         "3": {"name": "entity.name.namespace.def"}, "4": {"name": "keyword.control.import.def"},
                                         "5": {"name": "variable.other.def"}},
                        },
                    ],
                },
            ]
        },


        "expression": {
            "patterns": [
                {
                    "name": "string.quoted.double.def",
                    "begin": '"',
                    "end": '"',
                    "beginCaptures": {"0": {"name": "punctuation.definition.string.begin.def"}},
                    "endCaptures": {"0": {"name": "punctuation.definition.string.end.def"}},
                },
                {"name": "variable.parameter.def", "match": r"\b[A-Z][A-Z0-9_]*(?![A-Za-z0-9_])"},
                {"name": "keyword.control.question.def", "match": r"\?"},
                {"name": "keyword.control.finish.def", "match": r"\.(?=\s*$)"},  # the full stop of a rule: the word ends there
                {"name": "constant.numeric.def", "match": r"(?<![\w.])[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b"},
                {"name": "constant.numeric.raised.def", "match": RAISED + "+"},
                {"name": "keyword.operator.def", "match": rf">=|<=|[<>=+\-*/#:|{SIGNS}]"},
                {"name": "punctuation.section.brackets.def", "match": r"[\[\],]"},
            ]
        },
    },
}

# Python's re is close enough to Oniguruma to catch typos in the regexes above
def check(node):
    if isinstance(node, dict):
        for key in ("match", "begin", "end"):
            if key in node:
                # an `end` can use its rule's `begin` indent through \1: give Python's
                # standalone compile a capture to refer to
                re.compile(re.sub(r"\\p\{\w+\}", "x", (r"(.*)" if key == "end" else "") + node[key]))  # Python knows no \p{Sm}
        for value in node.values():
            check(value)
    elif isinstance(node, list):
        for value in node:
            check(value)


check(grammar)
# which embedded block is which VS Code language (for comments, brackets, ...)
package_path = Path(__file__).parent / "package.json"
package = json.loads(package_path.read_text())
package["contributes"]["grammars"][0]["embeddedLanguages"] = {
    **{f"meta.embedded.block.{name}": language for name, (_, language) in LANGUAGES.items()},
    "meta.embedded.block.c": "c"}
package_path.write_text(json.dumps(package, indent=2, ensure_ascii=False) + "\n")

path = Path(__file__).parent / "syntaxes" / "def.tmLanguage.json"
path.write_text(json.dumps(grammar, indent=2, ensure_ascii=False) + "\n")
print("wrote", path)
