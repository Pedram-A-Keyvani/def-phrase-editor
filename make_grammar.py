"""Writes syntaxes/def.tmLanguage.json. Edit this file, then run: python3 make_grammar.py [LIBRARY]

VS Code colors the C in a file by this grammar alone, before anything is read. Which languages have C in their bodies, and the words of
their other lines, is read here from the library (the folder def-phrase-lib beside this one, unless LIBRARY says): run it again when
that changes."""
import json
import re
import sys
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
LIBRARY = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "def-phrase-lib"


def languages_in_c(folder):
    """The languages of the library whose body is C (the fact `in c`), and the words of their own lines, listed in the comment over each"""
    found = {}
    for file in sorted(folder.rglob("*.def")):
        for over, name, below in re.findall(r"((?:.+\n)*)^language[ \t]+(\w+)[ \t]*\n((?:[ \t].*\n|\n)*)", file.read_text(encoding="utf-8"), re.M):
            if re.search(r'\["in c"\] is true', below):
                found[name] = re.findall(r"^ {2,}([a-z]+) {2,}\S", over, re.M)
    return found


IN_C = languages_in_c(LIBRARY)
if not IN_C:
    sys.exit(f"no language in {LIBRARY} has C in its body: give the folder of the library")
MODIFIER = r"(?:[a-z]\w*)"  # a word in front of a definition: one of a def that speaks of `self`
HOOKS = r"(?:define|body|line|page|read|lines|done|command)"  # hook MOMENT under an entry
SIGNS = r"\p{Sm}⌊⌋⌈⌉"  # Unicode's signs of mathematics
RAISED = r"[\p{No}\p{Lm}]"  # small, above the line: `x²`, `xⁿ`
# The words of a library (say, repeat, is, two, ...) are colored by the extension from what the
# library itself says (semantic colors), so none is listed here.


def either(name):
    """NAME as the start of a word, with a capital too when no sign ends the line: `Html is "a".` is a sentence"""
    return rf"{name}|{name.capitalize()}(?=\s.*[^\s.?:;]\s*$)"


def body_rule(name, scope):
    """NAME PATTERN: the indented body below is written in that language, under what is said of the word, further in."""
    return {
        "name": f"meta.def.{name}.def",
        "begin": rf"^()({either(name)})\s+(\S.*)$",  # nothing in front: `render html page` is a call
        "beginCaptures": {
            "1": {"name": "storage.modifier.def"},
            "2": {"name": "storage.type.def.def"},
            "3": {"patterns": [{"include": "#pattern"}]},
        },
        "end": r"^(?=\S)",
        "patterns": [{"begin": r"^(?= {8}|\t\t)", "end": r"^(?! {8}|\t\t)", "patterns": [{"include": "#expression"}]},
                     {"name": f"meta.embedded.block.{name}", "begin": r"^(?=[ \t])", "end": r"^(?=\S)",
                      "patterns": [{"include": scope}]}],
    }


# A word written inside another: the same, a level in. Its body is every line further in than it.
INSIDE = r"^(?=\1[ \t]|\s*$)"


def inside_rule(name, scope):
    return {
        "name": f"meta.def.{name}.inside.def",
        "begin": rf"^([ \t]+)({either(name)})\s+(\S.*[^\s.?:;])\s*$",
        "beginCaptures": {"2": {"name": "storage.type.def.def"}, "3": {"patterns": [{"include": "#pattern"}]}},
        "while": INSIDE,
        "contentName": f"meta.embedded.block.{name}",
        "patterns": [{"include": scope}],
    }


def capital_too(words):
    """WORDS, each with a capital or without: one can begin a sentence"""
    return "|".join(f"[{word[0].upper()}{word[0]}]{re.escape(word[1:])}" for word in words) or r"(?!)"


def own_line(words):
    """what a line of a language whose body is C has: its own words, the kinds the kernel knows, signs and places"""
    return [
        {"name": "keyword.control.def", "match": rf"\b(?:{capital_too(words)})\b"},
        {"name": "storage.modifier.def", "match": r"\b(?:value|int|float|text|list|table|bool|range|stream|nothing)\b"},
        {"name": "keyword.operator.def", "match": r"[-+*/%]|[<>]=?|\b(?:and|not)\b"},
        {"name": "punctuation.separator.def", "match": r","},
        {"name": "variable.parameter.def", "match": r"\b[A-Z][A-Z0-9_]*(?![A-Za-z0-9_])"},
    ]


def c_rule(name, words):
    """NAME PHRASE: lines of the language's own a level in, each with C further in; what is said of the word, and its proofs"""
    any_word = capital_too(words)
    return {
        "name": f"meta.{name}.def",
        "begin": rf"^((?:{MODIFIER}\s+)*)({either(name)})\s+(.*)$",
        "beginCaptures": {
            "1": {"name": "storage.modifier.def"},
            "2": {"name": "storage.type.def.def"},
            "3": {"patterns": [{"include": "#pattern"}]},
        },
        "end": r"^(?=\S)",
        "patterns": [
            {
                "begin": rf"^( {{4}}|\t)((?:{any_word})\b.*)$",
                "beginCaptures": {"2": {"patterns": own_line(words)}},
                "end": r"^(?! {8}|\t\t|\s*$)",
                "patterns": [{"name": "meta.embedded.block.c", "begin": r"^(?= {8}|\t\t)", "end": r"^(?! {8}|\t\t|\s*$)",
                              "patterns": [{"include": "source.c"}]}],
            },
            {"include": "#expression"},
        ],
    }


def c_inside_rule(name, words):
    any_word = capital_too(words)
    return {
        "name": f"meta.{name}.inside.def",
        "begin": rf"^([ \t]+)({either(name)})\s+(\S.*[^\s.?:;])\s*$",
        "beginCaptures": {"2": {"name": "storage.type.def.def"}, "3": {"patterns": [{"include": "#pattern"}]}},
        "while": INSIDE,
        "patterns": [
            {
                "begin": rf"^([ \t]+)((?:{any_word})\b.*)$",
                "beginCaptures": {"2": {"patterns": own_line(words)}},
                "while": INSIDE,
                "contentName": "meta.embedded.block.c",
                "patterns": [{"include": "source.c"}],
            },
            {"include": "#expression"},
        ],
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
        *[{"include": f"#{name}-def"} for name in IN_C],
        *[{"include": f"#{name}-inside"} for name in LANGUAGES],
        *[{"include": f"#{name}-inside"} for name in IN_C],
        {"include": "#def-inside"},
        {"include": "#shared-c-block"},
        {"include": "#def"},
        {"include": "#statement"},
        {"include": "#expression"},
    ],
    "repository": {
        # an entry (language NAME, statement NAME, ...): its hooks open their own bodies
        "language-line": {
            "name": "meta.language.def",
            "begin": r"^(language|statement|mistake)\s+(\S.*?)\s*$",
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

        **{f"{name}-def": c_rule(name, words) for name, words in IN_C.items()},
        **{f"{name}-inside": inside_rule(name, scope) for name, (scope, _) in LANGUAGES.items()},
        **{f"{name}-inside": c_inside_rule(name, words) for name, words in IN_C.items()},
        "def-inside": {
            "match": rf"^([ \t]+)({either('def')})\s+(\S.*[^\s.?:;])\s*$",
            "captures": {"2": {"name": "storage.type.def.def"}, "3": {"patterns": [{"include": "#pattern"}]}},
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
        # def ... : the indented body below is def-phrase (handled by the top-level patterns)
        "def": {
            "match": rf"^((?:{MODIFIER}\s+)*)({either('def')})\s+(.*)$",
            "captures": {
                "1": {"name": "storage.modifier.def"},
                "2": {"name": "storage.type.def.def"},
                "3": {"patterns": [{"include": "#pattern"}]},
            },
        },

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
                    "begin": r"^([Rr]esources)\s*$",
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
                    "patterns": [  # `"You have {chips} chips."`; `{{` is the sign itself
                        {"name": "constant.character.escape.def", "match": r"\{\{|\}\}"},
                        {
                            "name": "meta.embedded.def",
                            "begin": r'\{(?=[^{}"]+\})',
                            "end": r"\}",
                            "beginCaptures": {"0": {"name": "punctuation.section.embedded.begin.def"}},
                            "endCaptures": {"0": {"name": "punctuation.section.embedded.end.def"}},
                            "patterns": [{"include": "#expression"}],
                        },
                    ],
                },
                {"name": "variable.parameter.def", "match": r"\b[A-Z][A-Z0-9_]*(?![A-Za-z0-9_])"},
                {"name": "keyword.control.question.def", "match": r"\?"},
                {"name": "punctuation.terminator.def", "match": r"[.:;](?=\s|$)"},  # where a sentence ends, or opens what belongs to it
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
        for key in ("match", "begin", "end", "while"):
            if key in node:
                # an `end` can use its rule's `begin` indent through \1: give Python's
                # standalone compile a capture to refer to
                re.compile(re.sub(r"\\p\{\w+\}", "x", (r"(.*)" if key in ("end", "while") else "") + node[key]))  # Python knows no \p{Sm}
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
