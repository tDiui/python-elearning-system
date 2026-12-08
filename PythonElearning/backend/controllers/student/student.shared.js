const { PrismaClient, Prisma } = require('@prisma/client');

const prisma = global.__pylearnPrisma || new PrismaClient();
if (!global.__pylearnPrisma) global.__pylearnPrisma = prisma;

module.exports = { prisma, Prisma };
