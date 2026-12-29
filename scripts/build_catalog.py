"""Build an offline course catalogue from dated, local source files. See docs/catalog.md."""
import argparse
import csv
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRACKS = [(150, 153), (159, 165), (171, 175), (181, 184), (190, 193)]
DEPARTMENTS = {"001": "数学科学学院", "004": "物理学院", "010": "化学与分子工程学院",
               "047": "深圳研究生院", "048": "信息科学技术学院", "084": "前沿交叉学科研究院",
               "232": "材料科学与工程学院"}
DAYS = "一二三四五六日"
SLOT = re.compile(r"星期([一二三四五六日])\(第(\d+)节-第(\d+)节\)(?:\(([单双])\))?")


def plan_courses(raw, plan):
    """Attach per-track headings, rather than treating every elective as a chemistry elective."""
    pages = {int(n): body for n, body in re.findall(r"·(\d+)·(.*?)(?=·\d+·|\Z)", raw, re.S)}
    courses = {}

    def record(code, name, credit, index, page, cat, kind="", term=""):
        if code == "新开课":
            if name != "化学生物学实验":
                raise ValueError(name)
            code = "NEW-CHEMBIO-LAB"
        item = courses.setdefault(code, dict(id=code, name=name, credits=credit,
            unit=DEPARTMENTS.get(code[:3], "化学与分子工程学院"), plan={}))
        if item["credits"] != credit:
            raise ValueError(f"不同方向学分不一致 {code} {name}")
        item["plan"][index] = [cat, page, kind, term]

    for i, ((begin, end), track) in enumerate(zip(TRACKS, plan["tracks"].values(), strict=True)):
        for row in plan["core"] + plan["info"] + track["extra"]:
            kind = "表内任选" if row["id"] == "01031100" and not track["todayRequired"] else "必修"
            record(row["id"], row["name"], row["credits"], i, track["page"], row["category"], kind, row["term"])
        dest, group = None, ""
        for number in range(begin, end + 1):
            lines = [s.strip() for s in pages[number].splitlines() if s.strip()]
            for j, line in enumerate(lines):
                if re.match(r"3\.1\.\d", line):
                    dest = "专业选修"
                    group = ("方向必修" if "必修" in line else "数理推荐" if "数理" in line else
                             "深圳" if "深圳" in line else "")
                if re.match(r"3\.2\.\d", line):
                    dest = "自主选修"
                    group = "专业科学类" if "专业科学类" in line else "人工智能类" if "人工智能类" in line else ""
                if re.match(r"3\.3 |六、", line):
                    break
                if not dest:
                    continue
                m = re.fullmatch(r"(\d{8}|新开课)\s+(?:(.*?)\s+)?(?:任选|专业选修|深圳)\s+(\d+)\s+(\d+)(.*)", line)
                if not m:
                    continue
                code, name, credit, _, tail = m.groups()
                if not name:
                    name = lines[j-1] + lines[j+1]
                name = "AI for Science 前沿讲座" if code == "23205015" else re.sub(r"\s+", "", name)
                term = re.search(r"(大[一二三四]/[上下]|暑期|上|下)$", tail)
                term = term[1].replace("/", "") if term else ""
                if code == "04717056":
                    term = "大三下"
                record(code, name, int(credit), i, number, dest, group, term)
        for row in track["required"]:
            if courses[row["id"]]["plan"][i][2] != "方向必修":
                raise ValueError("方向必修缺失 " + row["id"])
    return courses


def ge_courses(documents):
    courses = {}
    for source, pages, start, count in documents:
        series = None
        seen = set()
        for p, text in enumerate(pages[start-1:], start):
            for line in text.splitlines():
                line = " ".join(line.split())
                if match := re.match(r"系列 (I|II|III|IV)\.", line):
                    series = match[1]
                match = re.match(r"^\d+ (\w{8}) (.*?) (\S+) ([1234]) ((?:实地研学)?(?:通识核心课|通选课))", line)
                if not match:
                    continue
                code, name, unit, credits, kind = match.groups()
                if not series or code in seen:
                    raise ValueError("通识数据异常 " + code)
                seen.add(code)
                # Later handbook wins when the same code occurs in both lists.
                prior = courses.get(code, {})
                courses[code] = dict(id=code, name=name, unit=unit, credits=int(credits),
                                     ge=[series, kind], refs={**prior.get("refs", {}), source:p})
        if len(seen) != count:
            raise ValueError(f"{source} 版本不符，识别到 {len(seen)} 门")
    return courses


def historical_courses(path):
    groups = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            code = row["课程号"].strip()
            if not re.fullmatch(r"[A-Za-z0-9]{8}", code) or not row["执行计划编号"].startswith("BZ25261"):
                raise ValueError("仅接受 2025 秋课表")
            credits = float(row["学分"])
            kind = row["课程类型"]
            course = groups.setdefault(code, dict(id=code, name=row["课程名称"].strip(),
                unit=row["开课单位"], credits=credits, kind=kind, sections=[]))
            if (course["name"], course["credits"]) != (row["课程名称"].strip(), credits):
                raise ValueError(code + " 名称或学分冲突")
            raw = row["上课时间"].strip()
            if SLOT.sub("", raw):
                raise ValueError("时段格式无法识别 " + raw)
            slots = [[DAYS.index(d)+1, int(a), int(b), flag] for d, a, b, flag in SLOT.findall(raw)]
            notes = row["备注"]
            # Keep a few public eligibility flags, never copy free text such as contacts.
            flags = [key for key in ("男生班","女生班","Python语言","C语言","英文班","双语","挑战班","研本合上","留学生","重修班",
                    "限本院","限选","小班","免修成绩","请勿选","补录成绩") if key in notes]
            course["sections"].append([row["班号"], row["教师"].strip(), row["起止周"], slots,
                    "、".join(flags), row["开课单位"] if row["开课单位"] != course["unit"] else ""])
    if len(groups) != 2037 or sum(len(c["sections"]) for c in groups.values()) != 3152:
        raise ValueError("历史课表版本不符")
    return groups


def build(plan, raw, general, history):
    union = dict(history)
    for code, row in general.items():
        if code in history:
            row["kind"] = history[code]["kind"]
        union[code] = row
    for code, row in plan_courses(raw, plan).items():
        prev = union.get(code, {})
        union[code] = {**prev, **row}
    for code, old in history.items():
        row = union[code]
        row["sections"] = old["sections"]
        if row["credits"] != old["credits"]:
            row["oldCredits"] = old["credits"]
        if row["name"] != old["name"]:
            row["oldName"] = old["name"]
        if row["unit"] != old["unit"]:
            for section in row["sections"]:
                if not section[5]:
                    section[5] = old["unit"]
    return dict(tracks=list(plan["tracks"]), records=sorted(union.values(), key=lambda x:x["id"]))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("chem", type=Path)
    ap.add_argument("history", type=Path)
    ap.add_argument("ge", type=Path)
    ap.add_argument("book", type=Path)
    args = ap.parse_args()

    def pages(path):
        if path.suffix == ".json":
            return json.loads(path.read_text(encoding="utf-8"))
        from pypdf import PdfReader
        return [p.extract_text() for p in PdfReader(path).pages]

    handbook = ge_courses([("ge25", pages(args.ge), 1, 325), ("spring26", pages(args.book), 145, 326)])
    base = json.loads((ROOT/"data/curriculum.js").read_text(encoding="utf-8").split("=",1)[1].strip().rstrip(";"))
    result = build(base, args.chem.read_text(encoding="utf-8-sig"), handbook, historical_courses(args.history))
    out = "globalThis.CourseArchive = " + json.dumps(result, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT/"data/catalog.js").write_text(out, encoding="utf-8")
    print("课程",len(result["records"]), "通识",len(handbook),
          "培养方案",sum("plan" in c for c in result["records"]))
    print("各方向",Counter(i for c in result["records"] for i in c.get("plan",{})))
