#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate the settings-IA proposal SVGs (wireframes, not pixel truth).

Usage: python gen_svgs.py [outdir]   ->  writes fig1..fig5 .svg there.
"""
from __future__ import annotations

import sys
from pathlib import Path

OUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent

# ---------------------------------------------------------------- palette
BG = "#0e1015"
PAGE = "#171a20"
CARD = "#1d2129"
CARD2 = "#232833"
LINE = "#2e3442"
LINE2 = "#3b4354"
TXT = "#e9ecf2"
SEC = "#a5adbd"
TER = "#6f7889"
ACC = "#7aa2ff"
OK = "#30d158"
WARN = "#ffb340"
BAD = "#ff6b6b"
VIO = "#a78bfa"
FONT = "'Segoe UI','Microsoft YaHei',system-ui,sans-serif"


def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def cw(ch: str, size: float) -> float:
    """Approximate advance width: CJK ≈ 1em, latin ≈ 0.55em."""
    return size * (1.0 if ord(ch) > 0x2E7F else 0.55)


def wrap(text: str, max_px: float, size: float = 11) -> list[str]:
    lines, cur, acc = [], "", 0.0
    for ch in text:
        w = cw(ch, size)
        if acc + w > max_px and cur:
            lines.append(cur)
            cur, acc = "", 0.0
        cur += ch
        acc += w
    if cur:
        lines.append(cur)
    return lines


def t(x, y, s, size=13, fill=SEC, weight=400, anchor="start", op=1.0):
    a = f' text-anchor="{anchor}"' if anchor != "start" else ""
    o = f' opacity="{op}"' if op != 1.0 else ""
    return (f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" '
            f'fill="{fill}" font-weight="{weight}"{a}{o}>{esc(s)}</text>')


def para(x, y, text, max_px, size=11, fill=SEC, lh=None):
    lh = lh or size * 1.36
    return "".join(t(x, y + i * lh, ln, size, fill) for i, ln in enumerate(wrap(text, max_px, size)))


def r(x, y, w, h, fill="none", rx=8, stroke=LINE, sw=1, dash=None, op=1.0):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    st = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    o = f' opacity="{op}"' if op != 1.0 else ""
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" '
            f'fill="{fill}"{st}{d}{o}/>')


def chip(x, y, label, fg=ACC, size=11, pad=8, h=20, weight=500) -> tuple[str, float]:
    w = len(label) * size * 0.92 + pad * 2
    return (r(x, y, w, h, fill=fg, rx=h / 2, stroke=None, op=0.16)
            + t(x + pad, y + h / 2 + size * 0.36, label, size, fg, weight), w)


def tw(text, size=11, weight=400) -> float:
    """Measured advance width of one line (ignores kerning)."""
    return sum(cw(ch, size) for ch in text) * (1.04 if weight >= 600 else 1.0)


def chip_w(label, size=11, pad=8) -> float:
    return tw(label, size) + pad * 2


def switch(x, y, on=True, w=34, h=18):
    cx = x + w - h / 2 - 1 if on else x + h / 2 + 1
    return (r(x, y, w, h, fill=OK if on else LINE2, rx=h / 2, stroke=None, op=0.9)
            + f'<circle cx="{cx}" cy="{y + h / 2}" r="{h / 2 - 2.5}" fill="#0e1015"/>')


def lead(_w, title, sub):
    return t(40, 42, title, 19, TXT, 600) + t(40, 66, sub, 12, TER)


def foot(h, note="dsh-context-compression-improved · 设置界面信息架构预案 · 线框示意，非像素稿"):
    return t(40, h - 16, note, 11, "#4b5364")


def svg(w, h, body, title="proposal"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
            f'viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)}">'
            f'<title>{esc(title)}</title>'
            f'<rect width="{w}" height="{h}" fill="{BG}"/>' + body + '</svg>')


def blk(x, y, w, h, title, detail="", *, accent=LINE, bg=CARD, title_fill=TXT,
        detail_fill=TER, right=None):
    out = [r(x, y, w, h, fill=bg, rx=8, stroke=accent)]
    ty = y + (26 if detail else h / 2 + 5)
    out.append(t(x + 14, ty, title, 13, title_fill, 500))
    if detail:
        out.append(t(x + 14, ty + 18, detail, 11, detail_fill))
    if right is not None:
        out.append(right)
    return "".join(out)


# ------------------------------------------------------------------ fig 1
def fig1() -> str:
    W = 1300
    FY, FX, FW = 100, 56, 740
    IX, IW = FX + 24, FW - 48
    content = []
    blocks = [
        ("上下文压缩选择器", "为当前会话选择压缩 Profile，并配置该 Profile 提供的参数。", 48, "plain"),
        ("压缩使用 LLM 能力（可「我已知晓」隐藏）", "费用与端点提示占首屏；真正相关的估计器卡在 8 个区块之后", 76, "warn"),
        ("引导重启按钮 + 引导面板", "首次进入自动展开，之后长期占一个按钮位", 46, "plain"),
        ("Profile 网格 · 10 张卡片", "2 列 × 5 行，min-height 112px，无分组、无差异摘要", 220, "key"),
        ("Auto Compact 触发水位", "数字输入 + 风险提示 + 独立「保存 Auto Compact 阈值」按钮", 72, "thr"),
        ("代码骨架压缩", "下拉 开 / 关", 52, "toggle"),
        ("轮尾沉降（实验）", "下拉 开 / 关（另有端点行）", 56, "toggle"),
        ("回合末意图摘要", "下拉 开 / 关", 52, "toggle"),
        ("压缩监控悬浮面板", "下拉 开 / 关", 54, "toggle"),
        ("估计器（可选）", "通道 / 供应商 / 模型 / 端点 / Key —— 与费用提示被 4 张开关卡隔开", 68, "plain"),
        ("省钱统计卡", "净节省 / 毛节省 / 召回抵消", 46, "plain"),
        ("价格目录声明", "价格目录复核日期 + 峰谷时段说明", 40, "plain"),
    ]
    y = FY + 18
    ys = []
    for i, (title, detail, hh, kind) in enumerate(blocks):
        if i in (5, 9):
            y += 14
        sty = {"plain": (CARD, LINE), "warn": ("#2a2118", "#8a5a12"),
               "key": (CARD, LINE2), "thr": ("#1e2533", ACC), "toggle": (CARD2, LINE2)}[kind]
        right = None
        if kind == "toggle":
            right = (r(IX + IW - 96, y + hh / 2 - 15, 82, 30, fill="#12151b", rx=6, stroke=LINE2)
                     + t(IX + IW - 88, y + hh / 2 + 4, "开 / 关 ▾", 11, SEC))
        content.append(blk(IX, y, IW, hh, title, detail, accent=sty[1], bg=sty[0], right=right))
        ys.append((y, hh, kind))
        y += hh + 5
    y_end = y

    # dashed box + label around the four toggle blocks
    y0, y1 = ys[5][0] - 6, ys[8][0] + ys[8][1] + 6
    content.append(r(IX - 8, y0, IW + 16, y1 - y0, fill="none", rx=10, stroke=VIO, sw=1.5, dash="6 5"))
    label = "4 张卡片 = 4 个布尔门（同一张表能装下的信息）"
    lx = IX + 150
    content.append(r(lx - 8, y0 - 19, tw(label, 11) + 12, 20, fill=BG, rx=6, stroke=None))
    content.append(t(lx, y0 - 4, label, 11, VIO, 500))

    for idx, num in ((3, "②"), (4, "①")):
        yy = ys[idx][0] + 16
        content.append(f'<circle cx="{IX + IW - 22}" cy="{yy}" r="9" fill="{ACC}"/>')
        content.append(t(IX + IW - 22, yy + 4, num, 11, "#0e1015", 700, "middle"))

    FH = y_end - FY + 16
    H = FY + FH + 40

    # ------------------------------------------------------------ right rail
    rail = []
    rx = 848
    rail.append(t(rx, FY + 30, "问题清单（可验收）", 13, TXT, 600))
    items = [
        ("①", "门限散落三处", "全局数字框 / Profile 隐含触发值 / Custom 每阶段 trigger·target；页面没有任何一处显示「当前生效水位」。"),
        ("②", "开关被当成功能", "代码骨架、轮尾沉降、意图摘要、监控面板各占一整张卡（≈180px × 4），信息密度极低。"),
        ("③", "条件卡变成空卡", "非 TokenPilot 档位下估计器渲染一张纯说明卡（EstimatorInactiveNotice）：锁由档位决定，却画在能力区。"),
        ("④", "提示与控件不相邻", "LLM 费用提示在最顶、估计器在第八块，说的却是同一件事。"),
        ("⑤", "档位无差异语义", "10 张卡平铺，只有一句 detail；用户看不出「换档会改变哪几个开关」。"),
        ("⑥", "死代码与无 UI 键", "7 个模块 523 行无人引用；minNetGain / zeroCopy / updateCheck / cardMerge / advisor* 五组配置键无界面。"),
    ]
    yy = FY + 62
    for num, title, desc in items:
        rail.append(f'<circle cx="{rx + 10}" cy="{yy - 4}" r="9" fill="{VIO}" opacity="0.18"/>')
        rail.append(t(rx + 10, yy, num, 11, VIO, 700, "middle"))
        rail.append(t(rx + 28, yy, title, 12.5, TXT, 600))
        rail.append(para(rx + 28, yy + 18, desc, 330, 11, SEC))
        yy += 22 + len(wrap(desc, 330, 11)) * 15 + 16

    body = (lead(W, "图 1 · 现状：一根约 2,400px 的平铺长列",
                 "设置 → 上下文压缩（settings.section，order 17）· 区块 12 个 · 分组 0 个 · 折叠 0 处 · 首屏被提示条与引导占据")
            + r(FX, FY, FW, FH, fill=PAGE, rx=12, stroke=LINE)
            + "".join(content)
            + r(rx - 16, FY, 416, FH, fill="#12151b", rx=12, stroke=LINE)
            + "".join(rail)
            + t(rx, FY + FH - 22, "实测：首屏 ~2,400px；Custom 编辑器展开后 >3,800px。", 11, TER)
            + foot(H))
    return svg(W, H, body, "现状线框")


# ------------------------------------------------------------------ fig 2
def fig2() -> str:
    W = 1300
    FY, FX, FW = 100, 56, 740
    IX, IW = FX + 24, FW - 48
    content = []
    y = FY + 18

    # status header
    content.append(r(IX, y, IW, 92, fill="#141821", rx=8, stroke=ACC, sw=1.2))
    content.append(t(IX + 14, y + 24, "上下文压缩", 14, TXT, 600))
    content.append(t(IX + 14, y + 44, "「平衡模式」正在生效 · 改动只影响新会话", 11, TER))
    cx = IX + 14
    for label, fg in (("档位 balanced", ACC), ("水位 80%", OK), ("净节省 +12.4K", OK), ("路由 直连", OK)):
        s, w = chip(cx, y + 56, label, fg)
        content.append(s)
        cx += w + 8
    content.append(t(IX + IW - 14, y + 26, "?", 13, TER, 600, "end"))
    y += 92 + 16

    # A profiles
    content.append(t(IX, y + 14, "A · 档位", 13, TXT, 600))
    content.append(t(IX + 56, y + 14, "三组：常规 / 实验 / 对照 · 卡片直写「换档会改变什么」", 11, TER))
    y += 28
    groups = [
        ("常规", [("平衡模式", "触发 80% · 确定性裁剪", True), ("Cache Strict", "只在压力时老化历史", False),
                  ("节省模式", "更小目标 · 更早清理", False), ("Adaptive", "仅当更省才老化", False)]),
        ("实验", [("TokenPilot 启发", "叠加去重 / 定位 / 估计器", False), ("PTC", "绝对水位 · 与窗口无关", False),
                  ("Flash 特化", "低触发 · 骨架常开 · 门槛 800", False)]),
        ("对照", [("插件关闭", "只用宿主原生行为", False), ("原生对照", "仅宿主头尾裁剪", False),
                  ("Custom", "手工编排阶段", False)]),
    ]
    cols = 3
    cwid = (IW - 2 * 10) / cols
    for gname, cards in groups:
        content.append(t(IX, y + 11, gname, 11, SEC, 600))
        content.append(t(IX + 34, y + 11, f"{len(cards)} 个", 10, TER))
        y += 18
        for i, (name, desc, cur) in enumerate(cards):
            r_i, c_i = divmod(i, cols)
            x = IX + c_i * (cwid + 10)
            yy = y + r_i * 70
            content.append(r(x, yy, cwid, 62, fill=CARD, rx=8, stroke=ACC if cur else LINE,
                             sw=1.6 if cur else 1))
            content.append(t(x + 12, yy + 22, name, 12, TXT, 600))
            if cur:
                content.append(r(x + cwid - 48, yy + 8, 38, 17, fill=ACC, rx=8, stroke=None, op=0.9))
                content.append(t(x + cwid - 29, yy + 20, "当前", 9.5, "#0e1015", 600, "middle"))
            content.append(para(x + 12, yy + 40, desc, cwid - 20, 10, TER, 13))
        y += ((len(cards) + cols - 1) // cols) * 70 + 6
    content.append(t(IX, y + 12, "收起实验 / 对照 ▴", 11, ACC, 500))
    y += 32

    # B threshold
    content.append(r(IX, y, IW, 150, fill=CARD, rx=8, stroke=LINE))
    content.append(t(IX + 14, y + 24, "B · 触发水位", 13, TXT, 600))
    content.append(t(IX + 104, y + 24, "门限只有一处：改这里，全链路联动", 11, TER))
    content.append(r(IX + IW - 128, y + 10, 114, 20, fill=OK, rx=10, stroke=None, op=0.15))
    content.append(t(IX + IW - 118, y + 24, "生效 80% · 已保存", 10.5, OK, 500))
    sx, sy, sww = IX + 40, y + 68, IW - 80
    content.append(f'<line x1="{sx}" y1="{sy}" x2="{sx + sww}" y2="{sy}" stroke="{LINE2}" stroke-width="4" stroke-linecap="round"/>')
    content.append(f'<line x1="{sx}" y1="{sy}" x2="{sx + sww * 0.6}" y2="{sy}" stroke="{ACC}" stroke-width="4" stroke-linecap="round"/>')
    for f in (0.0, 0.4, 0.6, 0.8, 1.0):
        content.append(f'<line x1="{sx + sww * f}" y1="{sy - 7}" x2="{sx + sww * f}" y2="{sy + 7}" stroke="{LINE2}"/>')
    content.append(f'<circle cx="{sx + sww * 0.6}" cy="{sy}" r="8" fill="{ACC}" stroke="#0e1015" stroke-width="2"/>')
    for f, lab in ((0.0, "50"), (0.4, "70"), (0.6, "80"), (0.8, "85"), (1.0, "90")):
        content.append(t(sx + sww * f, sy + 22, lab, 10, TER, 400, "middle"))
    for i, (lab, hot) in enumerate((("70 保守", False), ("80 标准", True), ("85 激进", False))):
        x = IX + 14 + i * 82
        content.append(r(x, y + 98, 74, 24, fill=ACC if hot else CARD2, rx=6,
                         stroke=None if hot else LINE2))
        content.append(t(x + 37, y + 114, lab, 10.5, "#0e1015" if hot else SEC, 600, "middle"))
    content.append(t(IX + 14, y + 140, "拖动即写（防抖 600ms），不再有独立「保存」按钮；与 Custom 每阶段 trigger 同源。", 10.5, TER))
    y += 150 + 16

    # collapsed groups
    for name, desc, badge in (
        ("C · 能力开关", "代码骨架 / 轮尾沉降 / 意图摘要 / 监控面板 / 去重指针 / 摘要定位 / 前缀稳定 / 读取状态", "2 项已改"),
        ("D · 路由与费用", "估计器通道 · 轮尾折叠端点 · 价格目录 · LLM 提示（收进组内，不再占首屏）", "宿主模型"),
        ("E · 高级", "Custom / PTC 编排 · 净收益门槛 · 更新检查 · 重置与导入导出", ""),
    ):
        lines = wrap(desc, 384, 10.5)
        hh = 22 + len(lines) * 14
        content.append(r(IX, y, IW, hh, fill=CARD, rx=8, stroke=LINE))
        content.append(t(IX + 14, y + 21, name, 12.5, TXT, 600))
        content.append(para(IX + 104, y + 18, desc, 384, 10.5, TER, 14))
        if badge:
            bw = chip_w(badge, 10) + 6
            content.append(r(IX + IW - bw - 34, y + (hh - 18) / 2, bw, 18, fill=VIO, rx=9, stroke=None, op=0.16))
            content.append(t(IX + IW - bw - 28, y + (hh - 18) / 2 + 13, badge, 10, VIO, 500))
        content.append(t(IX + IW - 18, y + hh / 2 + 4, "▾", 12, TER, 400, "middle"))
        y += hh + 6
    y_end = y

    FH = y_end - FY + 16
    H = FY + FH + 40

    rx = 848
    rail = [t(rx, FY + 30, "为什么这样分", 13, TXT, 600)]
    notes = [
        ("首屏 = 状态 + 档位 + 水位", "700px 左右，不滚动就能完成 90% 的调整；剩下的全部折叠。"),
        ("能力开关集中成一张表", "4 张卡 ≈ 720px → 8 行表 ≈ 260px；正交布尔门天生是表格，不是卡片。"),
        ("门限收敛到一处", "滑杆即控件即回显；Custom 每阶段 trigger/target 退化成同一滑杆的「按阶段展开」。"),
        ("依赖锁画在档位上", "估计器 → TokenPilot 卡上锁标；能力表里置灰一行并给「切到 X 解锁」，不再渲染空说明卡。"),
        ("提示随组走", "LLM 费用提示变成 D 组顶部状态条（绿/黄点 + 一句话），展开才看细则；localStorage 隐藏键退休。"),
        ("分组自带徽标", "「2 项已改 / 宿主模型」让改过的项一眼可见；SettingsGroup 的 modifiedCount 早已实现，只是没接上。"),
    ]
    yy = FY + 62
    for title, desc in notes:
        rail.append(t(rx, yy, "▸ " + title, 12.5, ACC, 600))
        rail.append(para(rx + 14, yy + 19, desc, 320, 11, SEC))
        yy += 24 + len(wrap(desc, 320, 11)) * 15 + 16
    rail.append(t(rx, FY + FH - 22, "改动量：+1 个分组组件 +1 张矩阵表；-4 张开关卡 -1 张空态卡。", 11, TER))

    body = (lead(W, "图 2 · 方案 A（推荐）：三阶递进 · 一屏定档，其余折叠",
                 "首屏只回答三个问题：我现在是什么档 / 它花了多少省了多少 / 我要改哪一个；首屏 ≈ 700px，C/D/E 折叠")
            + r(FX, FY, FW, FH, fill=PAGE, rx=12, stroke=LINE)
            + "".join(content)
            + r(rx - 16, FY, 416, FH, fill="#12151b", rx=12, stroke=LINE)
            + "".join(rail) + foot(H))
    return svg(W, H, body, "方案A 三阶递进")


# ------------------------------------------------------------------ fig 3
def fig3() -> str:
    W = 1300
    FY, FX, FW = 100, 56, 760
    MX, MW = FX + 208, 536
    rows = [
        ("代码骨架压缩", "正交 · 需精确 tokenizer · 只影响新会话", True, None, "≈120 tok"),
        ("轮尾沉降（实验）", "被替换原文撤出视图 · 可用回捞工具找回", True, None, "≈3.1K tok"),
        ("回合末意图摘要", "增长门控 >45% 且 >50K 才触发 · /ctx-summary 覆盖", False, None, "—"),
        ("压缩监控悬浮面板", "输入区旁悬浮球 · 统计走 SQLite 持久化", True, None, "—"),
        ("去重指针", "TokenPilot 预设选项", True, "tokenpilot-inspired", "—"),
        ("摘要定位块", "TokenPilot 预设选项", True, "tokenpilot-inspired", "—"),
        ("估计器通道", "宿主模型 / 直连端点", False, "tokenpilot-inspired", "—"),
        ("中刀 CardMerge", "合并相邻卡 · 目前只有配置键 cardMerge", False, None, "—"),
    ]
    content = []
    # left nav
    FH = max(FY + 88 + len(rows) * 44 + 58, 520)
    content.append(r(FX + 16, FY + 16, 176, FH - 32, fill="#141821", rx=8, stroke=LINE))
    nav = ["概览", "档位", "触发水位", "能力开关", "路由与费用", "高级编排", "统计明细"]
    yy = FY + 30
    for name in nav:
        cur = name == "能力开关"
        if cur:
            content.append(r(FX + 26, yy, 156, 26, fill=ACC, rx=6, stroke=None, op=0.14))
        content.append(t(FX + 38, yy + 17, name, 11.5, TXT if cur else SEC, 600 if cur else 400))
        yy += 32

    # matrix
    content.append(t(MX, FY + 40, "能力开关", 14, TXT, 600))
    content.append(t(MX + 76, FY + 40, "8 项 · 2 项已改 · 3 项被当前档位锁定", 10.5, TER))
    content.append(r(MX, FY + 54, MW, 30, fill="#141821", rx=6, stroke=LINE))
    for x, label in ((MX + 12, "能力"), (MX + 232, "依赖 / 影响"), (MX + 372, "实测省量"), (MX + MW - 52, "状态")):
        content.append(t(x, FY + 74, label, 10.5, TER, 600))
    ry = FY + 88
    for i, (name, desc, on, lock, gain) in enumerate(rows):
        if i % 2 == 0:
            content.append(r(MX, ry, MW, 44, fill="#191d25", rx=6, stroke=None))
        locked = lock is not None
        content.append(t(MX + 12, ry + 18, name, 11.5, TXT if not locked else SEC, 500))
        content.append(t(MX + 12, ry + 34, desc, 9.5, TER))
        if locked:
            content.append(r(MX + 232, ry + 14, 11, 11, fill="none", rx=2, stroke=WARN, sw=1.2))
            content.append(t(MX + 248, ry + 24, "切到 TokenPilot 启发", 9.5, WARN))
        content.append(t(MX + 372, ry + 24, gain, 10.5, OK if gain not in ("—",) else TER))
        content.append(switch(MX + MW - 46, ry + 13, on))
        ry += 44
    content.append(t(MX, ry + 18, "每行右侧 ? 展开字段说明（purpose / 默认值 / 范围 / 影响）—— FieldTooltip 已实现、未接线", 10, TER))
    FH = FH - FY if FH > FY else FH

    H = FY + FH + 40
    rx = 848
    rail = [t(rx, FY + 30, "何时选 B", 13, TXT, 600)]
    yy = FY + 62
    for line, color in (
        ("适合：用户明确「我不想滚动」，或设置页被嵌进更宽的宿主面板。", SEC),
        ("不适合：宿主设置页本身是单列分节（现状），左栏导航会与宿主一级导航打架。", SEC),
        ("折中：A 的 C/D/E 三组用同一张矩阵，但作为折叠抽屉内容，不引入第二级导航。", SEC),
    ):
        rail.append(para(rx, yy, line, 340, 11, color))
        yy += len(wrap(line, 340, 11)) * 15 + 14
    yy += 10
    rail.append(t(rx, yy, "矩阵的隐性收益", 12.5, TXT, 600))
    yy += 22
    for line in ("每行可带「省了多少 token」实测值，把设置页变成效果页。",
                 "锁标 + 「切到 X 解锁」把档位与能力的关系画出来，替代 10 张卡片的猜谜。",
                 "新增能力只需加一行，不再新增一张卡 —— 这是长期维护成本的决定项。"):
        rail.append(para(rx, yy, "· " + line, 330, 11, SEC))
        yy += len(wrap("· " + line, 330, 11)) * 15 + 12

    body = (lead(W, "图 3 · 方案 B（备选）：左栏分组导航 + 右侧能力矩阵",
                 "适合桌面宽屏；代价是设置页引入第二级导航，与宿主其它分节的单列风格不一致")
            + r(FX, FY, FW, FH, fill=PAGE, rx=12, stroke=LINE)
            + "".join(content)
            + r(rx - 16, FY, 416, FH, fill="#12151b", rx=12, stroke=LINE)
            + "".join(rail) + foot(H))
    return svg(W, H, body, "方案B 矩阵")


# ------------------------------------------------------------------ fig 4
def fig4() -> str:
    W = 1300
    TOP, PH = 100, 470
    content = []
    lx = 56
    lw = 600
    content.append(t(lx + 20, TOP + 30, "现状", 12, BAD, 600))
    content.append(t(lx + 66, TOP + 30, "4 个元素回答同一个问题", 11, TER))
    yy = TOP + 46
    content.append(r(lx + 20, yy, lw - 40, 112, fill=CARD, rx=8, stroke=LINE))
    content.append(t(lx + 34, yy + 24, "Auto Compact 触发水位", 12.5, TXT, 600))
    content.append(t(lx + 34, yy + 42, "Auto Compact 阈值（%）", 10, TER))
    content.append(r(lx + 34, yy + 48, 120, 28, fill="#12151b", rx=6, stroke=LINE2))
    content.append(t(lx + 46, yy + 67, "80", 12, TXT))
    content.append(r(lx + 168, yy + 48, 120, 28, fill="none", rx=6, stroke=LINE2))
    content.append(t(lx + 184, yy + 67, "保存阈值", 11, TER))
    content.append(t(lx + 34, yy + 96, "⚠ 低于 / 高于推荐范围时另起一条风险提示", 10, WARN))
    yy += 124

    content.append(t(lx + 20, yy + 12, "另两处门限（看不见）", 11, SEC, 600))
    yy += 24
    for a, b in (("Profile 档位", "每档隐含触发值与目标：balanced 80 / savings 更早 / flash 低触发"),
                 ("Custom 编辑器", "每阶段 trigger / target 各一个输入框（Fresh + Aggregate × 2）")):
        content.append(r(lx + 20, yy, lw - 40, 58, fill=CARD2, rx=8, stroke=LINE2, dash="5 4"))
        content.append(t(lx + 34, yy + 22, a, 11.5, TXT, 500))
        content.append(para(lx + 34, yy + 40, b, lw - 90, 10, TER, 12))
        yy += 66
    content.append(para(lx + 20, yy + 24, "用户要回答「我现在到底多少」得翻 3 个地方，且没有任何一处同时显示「当前生效值」；压缩弹层里还有第 4 处纯文字回显（summaryHint）。",
                       lw - 40, 10.5, BAD))

    rx = 688
    rw = 556
    content.append(t(rx + 20, TOP + 30, "建议", 12, OK, 600))
    content.append(t(rx + 66, TOP + 30, "一处可写，处处回显", 11, TER))
    yy = TOP + 46
    content.append(r(rx + 20, yy, rw - 40, 190, fill=CARD, rx=8, stroke=ACC, sw=1.2))
    content.append(t(rx + 34, yy + 26, "触发水位", 13, TXT, 600))
    content.append(t(rx + 100, yy + 26, "全链路同一契约：触发 · 最小回收量 · 近期尾窗", 10, TER))
    content.append(r(rx + rw - 146, yy + 14, 112, 20, fill=OK, rx=10, stroke=None, op=0.16))
    content.append(t(rx + rw - 136, yy + 28, "生效 80% · 已保存", 10, OK, 500))
    sx, sy, sww = rx + 60, yy + 86, rw - 160
    content.append(f'<line x1="{sx}" y1="{sy}" x2="{sx + sww}" y2="{sy}" stroke="{LINE2}" stroke-width="4" stroke-linecap="round"/>')
    content.append(f'<line x1="{sx}" y1="{sy}" x2="{sx + sww * 0.6}" y2="{sy}" stroke="{ACC}" stroke-width="4" stroke-linecap="round"/>')
    content.append(f'<circle cx="{sx + sww * 0.6}" cy="{sy}" r="9" fill="{ACC}" stroke="#0e1015" stroke-width="2"/>')
    for f, lab in ((0.0, "50"), (0.4, "70"), (0.6, "80"), (0.8, "85"), (1.0, "90")):
        content.append(f'<line x1="{sx + sww * f}" y1="{sy - 8}" x2="{sx + sww * f}" y2="{sy + 8}" stroke="{LINE2}"/>')
        content.append(t(sx + sww * f, sy + 24, lab, 10, TER, 400, "middle"))
    content.append(t(sx + sww * 0.6, sy - 20, "80", 11, ACC, 700, "middle"))
    for i, (lab, hot) in enumerate((("70 保守", False), ("80 标准", True), ("85 激进", False))):
        x = rx + 34 + i * 78
        content.append(r(x, yy + 128, 70, 24, fill=ACC if hot else CARD2, rx=6, stroke=None if hot else LINE2))
        content.append(t(x + 35, yy + 144, lab, 10.5, "#0e1015" if hot else SEC, 600, "middle"))
    content.append(para(rx + 34, yy + 172, "写：拖动即落库（防抖）· 回显：状态条芯片 / 弹层 hint / 档位卡 detail 共用同一个值",
                        rw - 70, 10, TER, 13))
    yy += 204
    content.append(r(rx + 20, yy, rw - 40, 104, fill=CARD2, rx=8, stroke=LINE2))
    content.append(t(rx + 34, yy + 24, "Custom 每阶段门限", 12, TXT, 600))
    content.append(para(rx + 34, yy + 42, "同一滑杆「按阶段展开」：Fresh 触发 70% → Aggregate 触发 55%，各自一条轨道，不另开表单。", rw - 90, 10, SEC, 13))
    content.append(para(rx + 34, yy + 64, "单位切换（tokens / context-percent）放在滑块右端，切换后轨道刻度即时重标。", rw - 90, 10, TER, 13))
    content.append(para(rx + 34, yy + 84, "「保存 / 重置」只保留在 E · 高级组尾，且重置二次确认。", rw - 90, 10, TER, 13))
    yy += 114
    content.append(t(rx + 20, yy + 16, "净收益门槛 minNetGain（当前无界面）", 11.5, TXT, 600))
    content.append(para(rx + 20, yy + 34, "作为同组第四个旋钮出现（0 = 关闭），而不是再开一张卡。", rw - 40, 10.5, TER, 13))

    H = TOP + PH + 60
    body = (lead(W, "图 4 · 门限合并细节：一个水位，三处回显",
                 "左边是现状（数字框 + 保存按钮 + 风险提示，另有 2 处隐式门限），右边是建议（滑杆即控件即回显）")
            + r(lx, TOP, lw, PH, fill=PAGE, rx=12, stroke=LINE)
            + r(rx, TOP, rw, PH, fill=PAGE, rx=12, stroke=LINE)
            + "".join(content) + foot(H))
    return svg(W, H, body, "门限合并细节")


# ------------------------------------------------------------------ fig 5
def fig5() -> str:
    W = 1300
    TOP = 118
    left = [("标题 + 描述", ""), ("LLM 使用提示", "可隐藏横幅"), ("引导按钮 + 面板", ""),
            ("Profile 网格 10 卡", "无分组"), ("Auto Compact 阈值卡", "数字框 + 保存"),
            ("代码骨架压缩卡", "on / off"), ("轮尾沉降卡", "on / off + 端点"), ("意图摘要卡", "on / off"),
            ("监控面板卡", "on / off"), ("估计器卡 / 空态卡", "条件渲染"), ("省钱统计卡", ""),
            ("价格目录声明", "")]
    right = [("状态头", "档位 · 水位 · 净节省 · 路由灯", ACC),
             ("A · 档位", "常规 / 实验 / 对照 三组 + 更多", ACC),
             ("B · 触发水位", "滑杆 + 三档快捷 + 生效回显", OK),
             ("C · 能力开关", "8 行矩阵 + 依赖锁 + ? 说明", VIO),
             ("D · 路由与费用", "估计器 / 折叠端点 / 价格 / LLM 提示", WARN),
             ("E · 高级", "Custom·PTC / minNetGain / 更新检查 / 重置", BAD)]

    LX, RX, LW, RW = 56, 700, 268, 300
    content = [t(LX, TOP - 12, "旧：12 个平铺区块", 12, SEC, 600), t(RX, TOP - 12, "新：5 个落点 + 1 个状态头", 12, SEC, 600)]
    for i, (name, sub) in enumerate(left):
        yy = TOP + i * 40
        content.append(r(LX, yy, LW, 34, fill=CARD, rx=6, stroke=LINE))
        content.append(t(LX + 12, yy + 15, name, 10.5, TXT, 500))
        if sub:
            content.append(t(LX + 12, yy + 28, sub, 9, TER))
    for i, (name, sub, color) in enumerate(right):
        yy = TOP + i * 66
        content.append(r(RX, yy, RW, 58, fill=CARD2, rx=8, stroke=color, sw=1.2))
        content.append(t(RX + 14, yy + 24, name, 12, TXT, 600))
        content.append(t(RX + 14, yy + 42, sub, 9.5, TER))

    mapping = [(0, 0, "合并"), (1, 4, "降级"), (2, 5, "降级"), (3, 1, "重组"),
               (4, 2, "重做"), (5, 3, "合并"), (6, 3, "合并"), (7, 3, "合并"),
               (8, 3, "合并"), (9, 4, "归位"), (10, 0, "上提"), (11, 4, "归位")]
    verb_color = {"合并": VIO, "降级": WARN, "重组": ACC, "重做": OK, "归位": TER, "上提": ACC}
    lab_x = LX + LW + 22
    for li, ri, verb in mapping:
        y1 = TOP + li * 40 + 17
        y2 = TOP + ri * 66 + 29
        color = verb_color[verb]
        path = f"M {LX + LW} {y1} C {lab_x + 90} {y1}, {RX - 110} {y2}, {RX} {y2}"
        content.append(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="1.1" opacity="0.45"/>')
        content.append(r(lab_x, y1 - 9, 40, 16, fill=color, rx=8, stroke=None, op=0.22))
        content.append(t(lab_x + 20, y1 + 3, verb, 9, color, 600, "middle"))

    # bottom panels
    PY = TOP + 12 * 40 + 30
    content.append(r(LX, PY, LW, 240, fill="#1a1520", rx=10, stroke=BAD, dash="5 4"))
    content.append(t(LX + 16, PY + 26, "顺带清掉的死代码", 12, BAD, 600))
    content.append(t(LX + 16, PY + 44, "7 个模块 · 523 行 · 无任何 import", 9.5, TER))
    for i, line in enumerate(["runtime/presets.ts 76", "runtime/update-checker.ts 90", "runtime/watchlist.ts 82",
                              "runtime/conflict-detect.ts 53", "client/CutTimeline.tsx 112",
                              "client/FieldTooltip.tsx 49 ← 留用", "client/SettingsGroup.tsx 61 ← 留用"]):
        content.append(t(LX + 16, PY + 66 + i * 18, line, 9.5, ACC if "留用" in line else TER))
    content.append(t(LX + 16, PY + 202, "后两个恰好是新设计要用、却从未接线", 9, ACC))
    content.append(t(LX + 16, PY + 216, "的两个组件（可折叠组 / 字段说明）。", 9, ACC))

    content.append(r(380, PY, 620, 232, fill="#141821", rx=10, stroke=LINE))
    content.append(para(400, PY + 26, "目前没有界面的 5 组配置键 —— 这次给它们位置，而不是继续藏在 JSON 里", 580, 11.5, TXT, 16))
    rows = [("minNetGain", "净收益门槛（默认 1000，0 = 关闭）", "E · 高级"),
            ("zeroCopy", "零拷贝模式（retrieve 只读会话日志）", "E · 高级"),
            ("updateCheck", "自更新预检查", "E · 高级"),
            ("cardMerge", "中刀：合并相邻卡 + 3 个阈值", "C · 能力开关 + 行内展开"),
            ("advisor*", "建议器通道 / 超时 / 刷新轮次 / 分数阈 / 采样 / 最小 token", "D · 路由与费用")]
    yy = PY + 54
    for k, desc, where in rows:
        content.append(t(400, yy + 14, k, 10.5, VIO, 600))
        content.append(t(496, yy + 14, desc, 10, SEC))
        content.append(t(976, yy + 14, where, 10, ACC, 500, "end"))
        yy += 24
    content.append(para(400, yy + 20, "迁移策略：先只读展示现值（带「来自 JSON」标记），再开放写入；不改变任何运行时语义。", 580, 9.5, TER, 13))

    H = PY + 240 + 44
    body = (lead(W, "图 5 · 迁移映射：12 个现有区块 → 5 个落点",
                 "退休 ≠ 删除能力：删除的是「一能力一卡片」的排布，能力本身全部保留（含目前无界面的 5 组配置键）")
            + "".join(content) + foot(H))
    return svg(W, H, body, "迁移映射")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in (("fig1-current.svg", fig1), ("fig2-ladder.svg", fig2),
                     ("fig3-matrix.svg", fig3), ("fig4-threshold.svg", fig4),
                     ("fig5-migration.svg", fig5)):
        data = fn()
        (OUT / name).write_text(data, encoding="utf-8")
        print("wrote", name, len(data), "bytes")


if __name__ == "__main__":
    main()
