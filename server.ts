import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface DirectoryIdentity {
  id: string;
  empNo: string;
  name: string;
  email: string;
  jobTitle: string;
  deptId: string;
  deptPath: string;
  department: string;
  roles: string[];
  primaryRole: string;
  securityLevel: 'L1' | 'L2' | 'L3' | 'L4';
  employmentType: 'REGULAR' | 'INTERN' | 'CONTRACTOR';
  workLocation: string;
  joinedAt: string;
  avatar: string;
}

function makeAvatarSvg(label: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><circle cx="60" cy="60" r="56" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="38" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DIRECTORY_IDENTITIES: DirectoryIdentity[] = [
  {
    id: 'usr_001',
    empNo: 'YS-1001',
    name: '林语澄',
    email: 'yucheng.lin@yisheng-corp.com',
    avatar: makeAvatarSvg('语澄', '#2563EB', '#4F46E5'),
    jobTitle: '资深全栈架构师',
    deptId: 'dept_arch',
    deptPath: '翼声科技集团 / 平台研发中心 / 业务架构部',
    department: '平台研发中心 · 业务架构部',
    roles: ['EMPLOYEE'],
    primaryRole: 'EMPLOYEE',
    securityLevel: 'L2',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2023-04-12'
  },
  {
    id: 'usr_002',
    empNo: 'YS-1002',
    name: '陈峻峰',
    email: 'junfeng.chen@yisheng-corp.com',
    avatar: makeAvatarSvg('峻峰', '#0F172A', '#1E3A8A'),
    jobTitle: '基础架构部总监',
    deptId: 'dept_infra',
    deptPath: '翼声科技集团 / 平台研发中心 / 基础架构部',
    department: '平台研发中心 · 基础架构部',
    roles: ['DEPT_LEADER', 'EMPLOYEE'],
    primaryRole: 'DEPT_LEADER',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2021-08-19'
  },
  {
    id: 'usr_003',
    empNo: 'YS-1003',
    name: '苏曼宁',
    email: 'manning.su@yisheng-corp.com',
    avatar: makeAvatarSvg('曼宁', '#F59E0B', '#D97706'),
    jobTitle: '高级企业文化运营专家',
    deptId: 'dept_hr',
    deptPath: '翼声科技集团 / 人力资源与文化部',
    department: '人力资源与文化部',
    roles: ['HR_OPERATOR', 'EMPLOYEE'],
    primaryRole: 'HR_OPERATOR',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 B座',
    joinedAt: '2022-03-01'
  },
  {
    id: 'usr_004',
    empNo: 'YS-1004',
    name: '韩筱婷',
    email: 'xiaoting.han@yisheng-corp.com',
    avatar: makeAvatarSvg('筱婷', '#EC4899', '#9333EA'),
    jobTitle: '文化社区主编 & 体验负责人',
    deptId: 'dept_ux',
    deptPath: '翼声科技集团 / 用户体验与设计中心',
    department: '用户体验与设计中心',
    roles: ['CULTURE_ADMIN', 'EMPLOYEE'],
    primaryRole: 'CULTURE_ADMIN',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '北京研发分部',
    joinedAt: '2022-11-15'
  },
  {
    id: 'usr_005',
    empNo: 'YS-1005',
    name: '张敬远',
    email: 'jingyuan.zhang@yisheng-corp.com',
    avatar: makeAvatarSvg('敬远', '#1E40AF', '#0F172A'),
    jobTitle: '联合创始人 / CTO',
    deptId: 'dept_exec',
    deptPath: '翼声科技集团 / 集团管理层',
    department: '集团管理层',
    roles: ['SUPER_ADMIN', 'DEPT_LEADER', 'EMPLOYEE'],
    primaryRole: 'SUPER_ADMIN',
    securityLevel: 'L4',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2018-01-10'
  },
  {
    id: 'usr_006',
    empNo: 'YS-1098',
    name: '周子昂',
    email: 'ziang.zhou@yisheng-corp.com',
    avatar: makeAvatarSvg('子昂', '#0EA5E9', '#2563EB'),
    jobTitle: '前端开发实习生',
    deptId: 'dept_arch',
    deptPath: '翼声科技集团 / 平台研发中心 / 业务架构部',
    department: '平台研发中心 · 业务架构部',
    roles: ['EMPLOYEE'],
    primaryRole: 'EMPLOYEE',
    securityLevel: 'L1',
    employmentType: 'INTERN',
    workLocation: '上海总部园区 A座',
    joinedAt: '2026-07-01'
  }
];

interface TokenPayload {
  jti: string;
  sub: string;
  role: string;
  authMethod: 'OIDC_SSO' | 'QR_SCAN' | 'CREDENTIAL';
  providerName: string;
  networkZone: 'INTRANET' | 'VPN' | 'PUBLIC';
  deviceTrust: 'TRUSTED_CORP' | 'BYOD';
  mfaVerified: boolean;
  iat: number;
  exp: number;
}

const revokedTokenIds = new Set<string>();
let claimedCredentialHash: { salt: string; hash: string } | null = null;

function hashPasscode(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(payload: TokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  if (!constantTimeEquals(signature, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function findMember(identifier: string): DirectoryIdentity | undefined {
  const normalized = identifier.trim().toLowerCase();
  return DIRECTORY_IDENTITIES.find(
    m =>
      m.id.toLowerCase() === normalized ||
      m.empNo.toLowerCase() === normalized ||
      m.email.toLowerCase() === normalized ||
      m.email.split('@')[0].toLowerCase() === normalized ||
      m.name.toLowerCase() === normalized
  );
}

function issueAuthBundle(
  member: DirectoryIdentity,
  opts: {
    authMethod: 'OIDC_SSO' | 'QR_SCAN' | 'CREDENTIAL';
    providerName: string;
    networkZone: 'INTRANET' | 'VPN' | 'PUBLIC';
    deviceTrust: 'TRUSTED_CORP' | 'BYOD';
    mfaVerified: boolean;
  }
) {
  const now = Date.now();
  const expiresAtMs = now + 8 * 60 * 60 * 1000;
  const sessionId = `sso_${crypto.randomUUID().slice(0, 12)}`;

  const token = signSessionToken({
    jti: sessionId,
    sub: member.id,
    role: member.primaryRole,
    authMethod: opts.authMethod,
    providerName: opts.providerName,
    networkZone: opts.networkZone,
    deviceTrust: opts.deviceTrust,
    mfaVerified: opts.mfaVerified,
    iat: now,
    exp: expiresAtMs
  });

  return {
    token,
    member,
    session: {
      sessionId,
      authMethod: opts.authMethod,
      providerName: opts.providerName,
      issuedAt: new Date(now).toLocaleString(),
      expiresAt: new Date(expiresAtMs).toLocaleString(),
      ipAddress: opts.networkZone === 'INTRANET' ? '10.24.18.62' : '180.168.42.19',
      networkZone: opts.networkZone,
      deviceTrust: opts.deviceTrust,
      mfaVerified: opts.mfaVerified
    }
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/auth/status', (_req, res) => {
    const hasEnvPasscode = Boolean(process.env.SSO_ADMIN_PASSCODE?.trim());
    res.json({
      hasEnvPasscode,
      hasClaimedPasscode: Boolean(claimedCredentialHash),
      requiresFirstRunSetup: !hasEnvPasscode && !claimedCredentialHash,
      providers: ['OIDC_SSO', 'QR_SCAN', 'CREDENTIAL']
    });
  });

  app.post('/api/auth/claim-passcode', (req, res) => {
    const envPasscode = process.env.SSO_ADMIN_PASSCODE?.trim();
    if (envPasscode || claimedCredentialHash) {
      res.status(409).json({ error: '企业安全口令已初始化，不支持重复绑定' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6) {
      res.status(400).json({ error: '安全口令长度至少需 6 位字符' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    claimedCredentialHash = { salt, hash: hashPasscode(passcode, salt) };
    res.json({ claimed: true });
  });

  app.post('/api/auth/sso-login', (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const member = findMember(identifier);
    if (!member) {
      res.status(404).json({ error: '统一组织架构中未找到匹配的员工身份标识' });
      return;
    }
    const authMethod =
      req.body?.authMethod === 'QR_SCAN' ? 'QR_SCAN' : 'OIDC_SSO';
    const networkZone =
      req.body?.networkZone === 'VPN' || req.body?.networkZone === 'PUBLIC'
        ? req.body.networkZone
        : 'INTRANET';
    const deviceTrust =
      req.body?.deviceTrust === 'BYOD' ? 'BYOD' : 'TRUSTED_CORP';
    const mfaVerified = Boolean(req.body?.mfaVerified);
    const providerName =
      authMethod === 'QR_SCAN'
        ? '企业移动工作台扫码认证'
        : '翼声集团 OIDC 统一身份网关';

    const bundle = issueAuthBundle(member, {
      authMethod,
      providerName,
      networkZone,
      deviceTrust,
      mfaVerified
    });
    res.json(bundle);
  });

  app.post('/api/auth/credential-login', (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const member = findMember(identifier);
    if (!member) {
      res.status(401).json({ error: '账号或企业安全口令校验失败' });
      return;
    }

    const envPasscode = process.env.SSO_ADMIN_PASSCODE?.trim();
    let valid = false;
    if (envPasscode) {
      valid = constantTimeEquals(passcode, envPasscode);
    } else if (claimedCredentialHash) {
      const candidateHash = hashPasscode(passcode, claimedCredentialHash.salt);
      valid = constantTimeEquals(candidateHash, claimedCredentialHash.hash);
    } else {
      res.status(400).json({ error: '请先完成企业安全口令初始化设置' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: '账号或企业安全口令校验失败' });
      return;
    }

    const networkZone =
      req.body?.networkZone === 'VPN' || req.body?.networkZone === 'PUBLIC'
        ? req.body.networkZone
        : 'INTRANET';
    const mfaVerified = Boolean(req.body?.mfaVerified);

    const bundle = issueAuthBundle(member, {
      authMethod: 'CREDENTIAL',
      providerName: '统一身份安全凭证网关',
      networkZone,
      deviceTrust: 'TRUSTED_CORP',
      mfaVerified
    });
    res.json(bundle);
  });

  app.get('/api/auth/me', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) {
      res.status(401).json({ error: 'SSO 会话未认证或已过期' });
      return;
    }
    const member = findMember(claims.sub);
    if (!member) {
      res.status(401).json({ error: '身份目录记录不存在' });
      return;
    }
    res.json({
      member,
      session: {
        sessionId: claims.jti,
        authMethod: claims.authMethod,
        providerName: claims.providerName,
        issuedAt: new Date(claims.iat).toLocaleString(),
        expiresAt: new Date(claims.exp).toLocaleString(),
        ipAddress: claims.networkZone === 'INTRANET' ? '10.24.18.62' : '180.168.42.19',
        networkZone: claims.networkZone,
        deviceTrust: claims.deviceTrust,
        mfaVerified: claims.mfaVerified
      }
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (claims?.jti) {
      revokedTokenIds.add(claims.jti);
    }
    res.json({ success: true });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    let viteInstance: Awaited<ReturnType<(typeof import('vite'))['createServer']>> | null = null;
    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa'
        })
      )
      .then(vite => {
        viteInstance = vite;
        return vite;
      })
      .catch(err => {
        console.error('Failed to initialize Vite dev middleware:', err);
        throw err;
      });

    app.use(async (req, res, next) => {
      try {
        const vite = viteInstance ?? (await viteReadyPromise);
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Yisheng IAM & Culture OS listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
