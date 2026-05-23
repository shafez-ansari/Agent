// Minimal RBAC: a role grants a set of permissions; a route names required perms.
const ROLE_PERMS = {
  admin:   ['user:read', 'user:write', 'admin:read', 'admin:write'],
  member:  ['user:read', 'user:write'],
  viewer:  ['user:read'],
};

export function permissionsForRoles(roles = []) {
  const out = new Set();
  for (const r of roles) for (const p of ROLE_PERMS[r] || []) out.add(p);
  return out;
}

export function requirePermission(perm) {
  return (req, res, next) => {
    const roles = req.user?.roles || [];
    const perms = permissionsForRoles(roles);
    if (!perms.has(perm)) {
      return res.status(403).json({ error: 'forbidden', required: perm, roles });
    }
    next();
  };
}
