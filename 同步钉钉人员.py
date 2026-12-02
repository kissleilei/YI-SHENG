#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
同步钉钉真实通讯录 -> src/data/directory.json
2026-12-01 建立。用法：
  1) 先拉用户ID（Bash）：
     DEPTS="889894001 812879841 694697322 69581027 65035964 1005366231 972281406 371248092 112699100 103863139 579804134 472669181 482394370 734633178 812914751"
     for d in $DEPTS; do dws contact dept list-members --depts $d --format json 2>/dev/null | grep -o '"userId": "[0-9]*"' | sed 's/.*: "//;s/"//'; done | sort -u > /tmp/ys-userids.txt
  2) 逐个拉详情：
     while read uid; do dws contact user get --user-id "$uid" --format json > "$TMP/ys-users/$uid.json"; done < /tmp/ys-userids.txt
  3) 运行本脚本：python 同步钉钉人员.py
"""
import json, glob, os, hashlib, urllib.parse

BASE = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'ys-users')
DEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'src', 'data', 'directory.json')
PALETTE = [('#2563EB', '#4F46E5'), ('#0891B2', '#2563EB'), ('#7C3AED', '#4F46E5'),
           ('#059669', '#0891B2'), ('#DB2777', '#7C3AED')]


def mask_email(email):
    if not email or '@' not in email:
        return ''
    local, domain = email.split('@', 1)
    if '.' in local:
        a, b = local.split('.', 1)
        return a[0] + '***.' + b + '@' + domain
    return local[0] + '***@' + domain


def avatar_svg(name, c1, c2):
    label = name[-2:] if len(name) >= 2 else name
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'
           f'<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">'
           f'<stop offset="0%" stop-color="{c1}"/><stop offset="100%" stop-color="{c2}"/>'
           f'</linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/>'
           f'<circle cx="60" cy="60" r="56" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>'
           f'<text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" '
           f'font-family="sans-serif" font-size="38" font-weight="700">{label}</text></svg>')
    return 'data:image/svg+xml;utf8,' + urllib.parse.quote(svg)


def main():
    files = glob.glob(os.path.join(BASE, '*.json'))
    out = []
    for f in files:
        d = json.load(open(f, encoding='utf-8'))
        raw = (d.get('result') or [{}])[0]
        r = raw.get('orgEmployeeModel') or {}
        name = r.get('orgUserName') or ''
        if not name:
            continue
        uid = r.get('orgUserId') or os.path.basename(f)[:-5]
        depts = r.get('depts') or []
        main_dept = next((x for x in depts if x.get('deptName')), {})
        labels = [l.get('name', '') for l in (r.get('labels') or [])]
        title = r.get('orgTitle') or ''
        is_boss = any(k in title for k in ['总经理', '总监', '经理', '部长', '主管', '副总'])
        is_admin = any('管理员' in x or '主管' in x for x in labels) or raw.get('isAdmin')
        level = 'L3' if is_admin else ('L2' if is_boss else 'L1')
        idx = int(hashlib.md5(uid.encode()).hexdigest()[:2], 16) % len(PALETTE)
        c1, c2 = PALETTE[idx]
        out.append({
            'id': 'usr_' + uid[-8:],
            'empNo': r.get('jobNumber') or '',
            'name': name,
            'email': mask_email(r.get('orgAuthEmail')),
            'avatar': avatar_svg(name, c1, c2),
            'jobTitle': title,
            'deptId': 'dept_' + str(main_dept.get('deptId', '')),
            'deptPath': '东莞公司 / ' + main_dept.get('deptPathName', '').replace('东莞公司-', ''),
            'department': main_dept.get('deptName', ''),
            'roles': ['ADMIN'] if is_admin else ['EMPLOYEE'],
            'primaryRole': 'ADMIN' if is_admin else 'EMPLOYEE',
            'securityLevel': level,
            'employmentType': 'REGULAR',
            'workLocation': '',
            'joinedAt': '',
            '_source': 'dingtalk',
            '_dingtalkUserId': uid,
        })
    out.sort(key=lambda x: x['empNo'])
    os.makedirs(os.path.dirname(DEST), exist_ok=True)
    open(DEST, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, indent=2))
    print(f'已同步 {len(out)} 人 -> {DEST}')
    if out:
        print(f'样例：{out[0]["name"]} / {out[0]["empNo"]} / {out[0]["email"]} / {out[0]["department"]}')


if __name__ == '__main__':
    main()
