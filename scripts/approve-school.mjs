// For operators with direct database access after independent affiliation checks.
import { PrismaClient } from '@prisma/client';
const [schoolId, reference] = process.argv.slice(2);
if (!/^[a-f0-9-]{36}$/.test(schoolId) || !/^REVIEW-[0-9]{6,14}$/.test(reference))
  throw Error('Supply the exact school ID and a nonpersonal REVIEW ticket number.');
const db = new PrismaClient();
try {
  await db.$transaction(async (tx) => {
    const approved = await tx.schoolReview.updateMany({
      where: { schoolId, approvedAt: null },
      data: { approvedAt: new Date() },
    });
    if (approved.count !== 1) throw Error('No pending review for that ID.');
    await tx.auditEvent.create({
      data: { schoolId, actorId: 'operator', action: 'Affiliation approved · ' + reference },
    });
  });
  console.log('Approved one pending school.');
} finally {
  await db.$disconnect();
}
