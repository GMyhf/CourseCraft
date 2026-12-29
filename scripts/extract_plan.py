"""从 2026 理科卷的化院章节文本重建本地规则。只用 Python 标准库。"""
from pathlib import Path
import re
import sys
import json

OUT = Path(__file__).resolve().parents[1] / "data" / "curriculum.js"
PAGES = {"化学": 147, "化学（人工智能方向）": 156, "材料化学": 168, "化学生物学": 178, "应用化学": 187}


def find_value(text, label):
    match = re.search(re.escape(label) + r"[：:](\d+)", text)
    if not match:
        raise ValueError("未能识别 " + label)
    return int(match[1])


def extract(raw):
    # 以书中印刷页码为准，允许只传入五个专业各自的相关页。
    pages = {int(n): text for n, text in re.findall(r"·(\d+)·(.*?)(?=·\d+·|\Z)", raw, re.S)}
    if not re.search(r"本科培养方案[（(]2026[）)]", raw):
        raise ValueError("请提供 2026 理科卷的文本")
    tracks, common, info = {}, [], []
    for key, page in PAGES.items():
        text = "\n".join(pages[p] for p in range(page, page + 5))
        compact = re.sub(r"\s", "", text)
        needs = {cat: find_value(compact, label) for cat, label in {
            "专业基础": "专业基础课", "专业核心": "专业核心课", "专业选修": "专业选修课",
            "自主选修": "自主选修课", "通识": "通识教育课", "大学英语": "大学英语课",
            "思政必修": "思想政治必修课", "思政选择性必修": "思政选择性必修课",
            "信息科学": "信息科学课", "军事理论": "军事理论", "国家安全教育": "国家安全教育课",
            "心理健康": "心理健康课", "体育": "体育课", "毕业论文": "毕业论文（设计）"
        }.items()}
        if find_value(compact, "毕业总学分") != 139 or find_value(compact, "劳动教育课") != 32:
            raise ValueError("毕业要求有变化，需要人工复核")
        text = re.sub(r"(0013020[12])\s+(（[一二]）)\s+高等数学（B）", r"\1 高等数学（B）\2", text)
        rows = []
        for line in text.splitlines():
            m = re.fullmatch(r"(\d{8})\s+(.+?)\s+(专业必修|任选)\s+(\d)\s+\d+.*?(大[一二三]/[上下]|深圳)", line.strip())
            if not m:
                continue
            code, name, role, value, term = m.groups()
            rows.append(dict(id=code, name=name.replace(" ", ""), credits=int(value), term=term.replace("/", ""),
                             category="专业基础" if code[:3] in ("001", "004") else "专业核心"))
        if not common:
            common = rows
            for code, name, value, term in re.findall(r"(048\d{5})\s+(\S+)\s+(\d)\s+\d+\s+\d+\s+(大[一二]/[上下])", text):
                info.append(dict(id=code, name=name, credits=int(value), term=term.replace("/", ""), category="信息科学"))
        extra = [row for row in rows if row not in common]
        if len(common) != 17 or len(info) != 4 or len(rows) != len(common) + len(extra):
            raise ValueError(key + " 的课号需要复核")
        for cat in ("专业核心", "专业基础", "信息科学"):
            if sum(c["credits"] for c in rows + info if c["category"] == cat) != needs[cat]:
                raise ValueError(key + " 的" + cat + "合计不符")
        required = []
        if key in ("材料化学", "化学生物学", "应用化学"):
            group = re.search(r"3\.1\.1\s*" + key + r"专业必修课(?:程)?：\s*(\d+)\s*学分(.*?)3\.1\.2", text, re.S)
            if not group:
                raise ValueError(key + " 的方向必修清单需要人工复核")
            for code, title, value in re.findall(r"(\d{8}|新开课)\s+(\S+)\s+任选\s+(\d+)", group[2]):
                # 手册尚未给出课号，使用显式占位符，不伪造教务课号。
                required.append(dict(id=code if code != "新开课" else "NEW-CHEMBIO-LAB",
                                     name=title, credits=int(value), category="专业选修"))
            if sum(c["credits"] for c in required) != int(group[1]):
                raise ValueError(key + " 的方向必修学分不符")
        tracks[key] = dict(page=page, needs=needs, required=required, extra=extra,
                           todayRequired="01031100今日化学专业必修" in compact)
    return dict(source="北京大学本科培养方案（2026）理科卷.pdf", edition=2026, total=139,
                tracks=tracks, core=common, info=info)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("用法：python scripts/extract_plan.py 化院章节.txt")
    result = extract(Path(sys.argv[1]).read_text(encoding="utf-8-sig"))
    OUT.write_text("globalThis.ChemPlan = " + json.dumps(result, ensure_ascii=False, indent=2) + ";\n",
                   encoding="utf-8")
    print(f"已核验 {len(result['tracks'])} 个方向，{len(result['core'])} 门共同基础与核心课，{len(result['info'])} 门信息科学课程。")
