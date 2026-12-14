# -*- coding: utf-8 -*-
"""极简 Markdown → HTML（仅覆盖方案文档用到的语法），用于生成可在线看的报告页。"""
import sys, re, html

src, out = sys.argv[1], sys.argv[2]
lines = open(src, encoding='utf-8').read().split('\n')

def inline(t):
    t = html.escape(t)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'~~([^~]+)~~', r'<del>\1</del>', t)
    return t

body = []
i = 0
while i < len(lines):
    ln = lines[i]
    if ln.startswith('```'):
        i += 1
        buf = []
        while i < len(lines) and not lines[i].startswith('```'):
            buf.append(html.escape(lines[i]))
            i += 1
        body.append('<pre><code>' + '\n'.join(buf) + '</code></pre>')
        i += 1
        continue
    m = re.match(r'^(#{1,4})\s+(.*)', ln)
    if m:
        lvl = len(m.group(1))
        body.append('<h%d>%s</h%d>' % (lvl, inline(m.group(2)), lvl))
        i += 1
        continue
    if ln.strip().startswith('|') and i + 1 < len(lines) and re.match(r'^\s*\|[\s:|-]+\|', lines[i+1]):
        head = [c.strip() for c in ln.strip().strip('|').split('|')]
        i += 2
        rows = []
        while i < len(lines) and lines[i].strip().startswith('|'):
            rows.append([c.strip() for c in lines[i].strip().strip('|').split('|')])
            i += 1
        t = '<table><thead><tr>' + ''.join('<th>%s</th>' % inline(c) for c in head) + '</tr></thead><tbody>'
        for r in rows:
            t += '<tr>' + ''.join('<td>%s</td>' % inline(c) for c in r) + '</tr>'
        body.append(t + '</tbody></table>')
        continue
    if re.match(r'^\s*[-*]\s+', ln):
        items = []
        while i < len(lines) and re.match(r'^\s*[-*]\s+', lines[i]):
            items.append(re.sub(r'^\s*[-*]\s+', '', lines[i]))
            i += 1
        body.append('<ul>' + ''.join('<li>%s</li>' % inline(x) for x in items) + '</ul>')
        continue
    if re.match(r'^\s*\d+\.\s+', ln):
        items = []
        while i < len(lines) and re.match(r'^\s*\d+\.\s+', lines[i]):
            items.append(re.sub(r'^\s*\d+\.\s+', '', lines[i]))
            i += 1
        body.append('<ol>' + ''.join('<li>%s</li>' % inline(x) for x in items) + '</ol>')
        continue
    if ln.strip().startswith('>'):
        body.append('<blockquote>%s</blockquote>' % inline(ln.strip().lstrip('> ')))
        i += 1
        continue
    if ln.strip() == '---':
        body.append('<hr>')
        i += 1
        continue
    if ln.strip():
        body.append('<p>%s</p>' % inline(ln))
    i += 1

css = """
body{font-family:-apple-system,'Segoe UI','Microsoft YaHei',sans-serif;max-width:960px;margin:40px auto;padding:0 24px;color:#1e293b;line-height:1.75}
h1{font-size:26px;border-bottom:3px solid #4f46e5;padding-bottom:10px}
h2{font-size:21px;margin-top:36px;color:#0f172a;border-left:4px solid #4f46e5;padding-left:10px}
h3{font-size:17px;margin-top:26px;color:#334155}
table{border-collapse:collapse;width:100%;margin:16px 0;font-size:14px}
th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;vertical-align:top}
th{background:#eef2ff}
code{background:#f1f5f9;padding:2px 5px;border-radius:4px;font-size:13px;color:#be123c}
pre{background:#0f172a;color:#e2e8f0;padding:16px;border-radius:8px;overflow-x:auto}
pre code{background:none;color:inherit;padding:0}
blockquote{border-left:4px solid #f59e0b;background:#fffbeb;margin:14px 0;padding:10px 16px;color:#78350f}
ul,ol{padding-left:26px}li{margin:5px 0}hr{border:none;border-top:1px solid #e2e8f0;margin:28px 0}
"""
open(out, 'w', encoding='utf-8').write(
    '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1">'
    '<title>V13 任务积分体系设计方案</title><style>' + css + '</style></head><body>'
    + '\n'.join(body) + '</body></html>'
)
print('生成:', out)
