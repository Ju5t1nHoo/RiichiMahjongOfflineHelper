import { Hono } from 'hono';
import { prisma } from './db';
import { authMiddleware, type Variables } from './auth';

export const players = new Hono<{ Variables: Variables }>();

// 搜索雀士（公开，游客可用）；返回每个雀士的绑定用户 id 列表
players.get('/', async (c) => {
  const q = c.req.query('q') ?? '';
  const list = await prisma.player.findMany({
    where: q ? { name: { contains: q } } : {},
    orderBy: { name: 'asc' },
    take: 100,
    include: { bindings: { select: { userId: true } } },
  });
  return c.json(list.map(({ bindings, ...p }) => ({ ...p, boundUserIds: bindings.map((b) => b.userId) })));
});

// 创建雀士（自动绑定给当前用户）
players.post('/', authMiddleware, async (c) => {
  const user = c.get('user');
  const { name, avatar } = await c.req.json();
  if (!name) return c.json({ error: '名称必填' }, 400);
  const player = await prisma.player.create({
    data: { name, avatar: avatar ?? null, bindings: { create: { userId: user.id } } },
    include: { bindings: { select: { userId: true } } },
  });
  const { bindings, ...rest } = player;
  return c.json({ ...rest, boundUserIds: bindings.map((b) => b.userId) }, 201);
});

// 编辑（任意绑定者可编辑）
players.patch('/:id', authMiddleware, async (c) => {
  const user = c.get('user');
  const id = c.req.param('id')!;
  const { name, avatar } = await c.req.json();
  const player = await prisma.player.findUnique({ where: { id }, include: { bindings: true } });
  if (!player || !player.bindings.some((b) => b.userId === user.id)) {
    return c.json({ error: '只能编辑自己绑定的雀士' }, 403);
  }
  const updated = await prisma.player.update({
    where: { id },
    data: { ...(name ? { name } : {}), ...(avatar !== undefined ? { avatar } : {}) },
  });
  return c.json(updated);
});

// 解绑（仅移除自己这条绑定，雀士仍在全局注册表）
players.delete('/:id', authMiddleware, async (c) => {
  const user = c.get('user');
  const id = c.req.param('id')!;
  const binding = await prisma.playerBinding.findUnique({
    where: { playerId_userId: { playerId: id, userId: user.id } },
  });
  if (!binding) return c.json({ error: '你未绑定该雀士' }, 403);
  await prisma.playerBinding.delete({ where: { id: binding.id } });
  return c.json({ ok: true });
});

// 绑定一个雀士（若尚未被我绑定；不要求「未绑定」）
players.post('/:id/bind', authMiddleware, async (c) => {
  const user = c.get('user');
  const id = c.req.param('id')!;
  const player = await prisma.player.findUnique({ where: { id } });
  if (!player) return c.json({ error: '雀士不存在' }, 404);
  const existing = await prisma.playerBinding.findUnique({
    where: { playerId_userId: { playerId: id, userId: user.id } },
  });
  if (existing) return c.json({ error: '你已绑定该雀士' }, 409);
  await prisma.playerBinding.create({ data: { playerId: id, userId: user.id } });
  return c.json({ ok: true });
});
