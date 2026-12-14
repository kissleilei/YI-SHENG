# -*- coding: utf-8 -*-
"""
把平台内置的 6 个演示人物（致谢卡里的虚构角色）加入员工目录，
便于后台查看其员工角色信息。标记 _source='demo-persona' / _demo=True，
与真实钉钉员工区分，避免混入真实榜单统计。
用法: python3 scripts/add-demo-personas.py <directory.json 路径>
"""
import json
import sys
from urllib.parse import quote

path = sys.argv[1]
with open(path, encoding='utf-8') as f:
    d = json.load(f)

# id 与演示致谢卡（prz_01/02/03）的 sender/recipient 对齐
people = [
    ('usr_001', 'DEMO-001', '林语澄', '资深全栈架构师', '平台研发中心 · 业务架构部',
     '翼声科技集团 / 平台研发中心 / 业务架构部', 'dept_arch', 'L2', '上海总部园区 A座'),
    ('usr_005', 'DEMO-002', '韩筱婷', '文化社区主编 & 体验负责人', '交互体验设计组',
     '翼声科技集团 / 用户体验与设计中心 / 交互体验设计组', 'dept_ux', 'L3', '上海总部园区 B座'),
    ('usr_006', 'DEMO-003', '赵承宇', '智能算法工程师', '智能算法实验室',
     '翼声科技集团 / 智能算法实验室', 'dept_ai_lab', 'L2', '上海总部园区 A座'),
    ('usr_007', 'DEMO-004', '吴思涵', '数据工程师', '数据工程团队',
     '翼声科技集团 / 数据工程团队', 'dept_data', 'L2', '上海总部园区 A座'),
    ('usr_008', 'DEMO-005', '陆伟明', '国际业务拓展经理', '国际业务拓展组',
     '翼声科技集团 / 国际业务拓展组', 'dept_intl', 'L3', '上海总部园区 B座'),
    ('usr_009', 'DEMO-006', '唐雪晴', '法务与合规专员', '法务与合规部',
     '翼声科技集团 / 法务与合规部', 'dept_legal', 'L2', '上海总部园区 A座'),
]

existing_ids = {m.get('id') for m in d}
added = []
for uid, empno, name, title, dept, deptpath, deptid, level, loc in people:
    if uid in existing_ids:
        continue
    initials = name[-2:]
    hue = sum(ord(c) for c in name) % 360
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'
           f'<rect width="120" height="120" rx="60" fill="hsl({hue},65%,55%)"/>'
           '<text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" '
           f'fill="#fff" font-family="sans-serif" font-size="38" font-weight="700">{initials}</text></svg>')
    d.append({
        'id': uid,
        'empNo': empno,
        'name': name,
        'email': '',
        'avatar': 'data:image/svg+xml;utf8,' + quote(svg),
        'jobTitle': title,
        'deptId': deptid,
        'deptPath': deptpath,
        'department': dept,
        'roles': ['EMPLOYEE'],
        'primaryRole': 'EMPLOYEE',
        'securityLevel': level,
        'employmentType': 'REGULAR',
        'workLocation': loc,
        'joinedAt': '',
        '_source': 'demo-persona',
        '_demo': True
    })
    added.append(name)

with open(path, 'w', encoding='utf-8') as f:
    json.dump(d, f, ensure_ascii=False, indent=2)
    f.write('\n')
print('%s: 新增 %d 人 %s, 当前 %d 人' % (path, len(added), added, len(d)))
