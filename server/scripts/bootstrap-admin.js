// Creates the first ACTIVE administrator. Refuses to run once any admin exists,
// so it cannot be used to add accounts or reset an existing administrator.
if (process.env.NODE_ENV !== 'production') require('dotenv/config');

const { hash } = require('bcryptjs');
const { PrismaClient, Role, UserStatus } = require('@prisma/client');

const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readInput(env = process.env) {
  const name = env.ADMIN_BOOTSTRAP_NAME?.trim();
  const phone = env.ADMIN_BOOTSTRAP_PHONE?.trim();
  const email = env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase() || undefined;
  const password = env.ADMIN_BOOTSTRAP_PASSWORD;
  const problems = [];
  if (!name || name.length < 2 || name.length > 100)
    problems.push('ADMIN_BOOTSTRAP_NAME must be 2-100 characters');
  if (!phone || !PHONE_PATTERN.test(phone))
    problems.push(
      'ADMIN_BOOTSTRAP_PHONE must be an E.164 number such as +923001234567',
    );
  if (email && (email.length > 254 || !EMAIL_PATTERN.test(email)))
    problems.push('ADMIN_BOOTSTRAP_EMAIL must be a valid email address');
  if (!password || password.length < 12 || password.length > 128)
    problems.push('ADMIN_BOOTSTRAP_PASSWORD must be 12-128 characters');
  if (problems.length) throw new Error(problems.join('\n'));
  return { name, phone, email, password };
}

async function bootstrapAdmin(prisma, input) {
  const passwordHash = await hash(input.password, 12);
  return prisma.$transaction(async transaction => {
    // Serialize concurrent bootstrap runs so two admins cannot both be created.
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('airmax:bootstrap-admin'))`;
    const admins = await transaction.user.count({
      where: { role: Role.ADMIN },
    });
    if (admins > 0) {
      throw new Error('An administrator already exists; bootstrap is disabled');
    }
    const user = await transaction.user.create({
      data: {
        name: input.name,
        phone: input.phone,
        email: input.email,
        passwordHash,
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
      },
      select: { id: true },
    });
    await transaction.auditLog.create({
      data: {
        action: 'user.admin_bootstrapped',
        entityType: 'User',
        entityId: user.id,
      },
    });
    return user;
  });
}

async function main() {
  const input = readInput();
  const prisma = new PrismaClient();
  try {
    const user = await bootstrapAdmin(prisma, input);
    console.log(`Administrator created: ${user.id}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(
      error?.code === 'P2002'
        ? 'A user with this phone or email already exists'
        : error.message,
    );
    process.exitCode = 1;
  });
}

module.exports = { bootstrapAdmin, readInput };
