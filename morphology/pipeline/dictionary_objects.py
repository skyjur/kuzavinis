"""Extract lexical objects from the original Kuzavinis article structure.

Double BR separates lexical headings; single BR introduces translation senses.
Numbered headings are cross-checked against the canonical scoped previews.
Unnumbered sections must agree with the article's headword (including its
printed variants). No morphological form is assigned by this extractor.
"""
import re
from collections import Counter
from html.parser import HTMLParser

from common import canonical, norm
from hashlib import sha256

SECTION = re.compile(r"<br\s*/?>\s*<br\s*/?>", re.I)
LINE = re.compile(r"<br\s*/?>", re.I)
BOLD = re.compile(r"<b>(.*?)</b>", re.I | re.S)
HEADING = re.compile(
    r"^\s*(<b>.*?</b>(?:[\s|(),;]*<b>.*?</b>)*)", re.I
)
NUMBER = re.compile(r"^(\d+)\.\s*(.+)$")
GRAMMAR = {
    "masculinum": ("N", "vyr. g."),
    "femininum": ("N", "mot. g."),
    "neutrum": ("N", "bev. g."),
    "adjectivum": ("ADJ", "būdv."),
    "verbum transitivum": ("V", "tranz. veiksmaž."),
    "verbum intransitivum": ("V", "intranz. veiksmaž."),
    "adverbium": ("ADV", "prieveiksm."),
    "pronomen": ("PRON", "įvard."),
    "praepositio": ("ADP", "priel."),
    "conjunctio": ("CONJ", "jungt."),
    "interjectio": ("INTJ", "jaust."),
}


class SourceText(HTMLParser):
    def __init__(self, value):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.titles = []
        self.feed(value)
        self.close()

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        title = dict(attrs).get("title")
        if tag == "a" and title:
            self.titles.append(title)

    @property
    def text(self):
        return "".join(self.parts).strip()


def local_preview(section, heading_end, tags):
    """Use only the scope's own first gloss, never its article's merged preview."""
    remainder = section[heading_end:]
    lines = LINE.split(remainder)
    own = ""
    for line in lines:
        # Citation abbreviations and grammatical/domain labels are annotations,
        # not gloss text. Stop at the first citation instead of mixing examples.
        line = re.split(r"<a\s+title=['\"][^>]*;", line, maxsplit=1, flags=re.I)[0]
        line = re.sub(r"<a\s+title=['\"][^>]*>.*?</a>", "", line, flags=re.I | re.S)
        plain = " ".join(SourceText(line).text.split())
        plain = re.sub(r"^\s*(?:\[[^\]]*\]\s*|\d+[.)]\s*)+", "", plain)
        own = plain.split(";")[0].strip()
        if own:
            break
    if len(own) > 100:
        own = own[:100].rstrip() + "…"
    grammar = []
    for title in tags:
        label = GRAMMAR.get(title.split(" –", 1)[0].strip())
        if label and label not in grammar:
            grammar.append(label)
    if any(pos == "N" for pos, _ in grammar):
        grammar.insert(0, ("N", "daiktav."))
    return {"own": own, "grammar": [{"pos": pos, "label": label} for pos, label in grammar], "branches": []}


def extract_objects(article_id, key, article, scoped):
    """Return explicit source sections with stable article-local IDs."""
    sections = SECTION.split(article)
    objects = []
    # Some articles restart the numbering in the proper-name group.
    headings = [HEADING.match(LINE.split(section, maxsplit=1)[0]) for section in sections]
    numbers = Counter()
    for match in headings:
        if match and (numbered := NUMBER.match(SourceText(match[1]).text)):
            numbers[int(numbered[1])] += 1
    bold_index = 0
    for ordinal, section in enumerate(sections):
        line = LINE.split(section, maxsplit=1)[0]
        match = headings[ordinal]
        if match:
            source = SourceText(match[1])
            heading = source.text.replace("|", "")
            numbered = NUMBER.match(heading)
            number = int(numbered[1]) if numbered else 0
            label = re.split(r"[,;\s]", numbered[2] if numbered else heading, maxsplit=1)[0]
            # An optional letter (Dardan(i)us) belongs to the printed variant.
            comparable = re.sub(r"\([^)]*\)", "", label)
            if norm(comparable).lstrip("-") == norm(key).lstrip("-") or str(number) in scoped:
                # Keep the original annotations separately for future alignment.
                after_heading = re.match(r"\s*(?:<i>\s*<a\b[^>]*>.*?</a>\s*</i>\s*)*", line[match.end():], re.I)
                tags = SourceText(match[1] + after_heading[0]).titles
                unique_number = number and numbers[number] == 1
                preview = (scoped.get(str(number)) if unique_number else None) or local_preview(section, match.end(), tags)
                objects.append({
                    "id": str(number) if unique_number else f"section-{ordinal + 1}",
                    "number": number,
                    "label": label,
                    "heading": heading,
                    "anchor": SourceText(BOLD.search(match[1])[1]).text,
                    "anchorIndex": bold_index,
                    "headingTags": tags,
                    "preview": preview,
                })
        bold_index += len(BOLD.findall(section))
    found_numbers = {str(obj["number"]) for obj in objects if obj["number"]}
    if found_numbers != set(scoped):
        raise ValueError(f"{article_id} {key}: source numbers {found_numbers} != previews {set(scoped)}")
    if len(objects) < 2:
        return []
    if len(objects) != len(sections) or len({obj["id"] for obj in objects}) != len(objects):
        raise ValueError(f"{article_id} {key}: not all lexical sections were identified")
    return objects


def homonym_metadata(original, articles):
    if len(original["keys"]) != len(articles):
        raise ValueError("Article identity mismatch")
    result = {}
    for article_id, (key, article) in enumerate(zip(original["keys"], articles)):
        scoped = original["scopedPreviews"].get(str(article_id), {})
        if not scoped and not SECTION.search(article):
            continue
        objects = extract_objects(article_id, key, article, scoped)
        if objects:
            result[str(article_id)] = objects
    return result


def web_metadata(original, articles):
    metadata = {k: original[k] for k in ("keys", "refs", "aliases", "previews", "scopedPreviews")}
    metadata["schemaVersion"] = 3
    metadata["homonyms"] = homonym_metadata(original, articles)
    metadata["objectIdentity"] = object_identity(metadata["homonyms"])
    return metadata

def object_identity(groups):
    """Bind the article-local wire ordinals to the ordered metadata IDs."""
    identities = {str(article): [obj["id"] for obj in objects]
                  for article, objects in groups.items()}
    return sha256(canonical(identities).encode("utf-8")).hexdigest()
