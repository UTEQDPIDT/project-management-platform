const mongoose = require('mongoose');

async function migrateEventScope(events) {
  const scopes = ['Interno', 'Externo'];
  const invalidCount = await events.countDocuments({
    $or: [
      { type: { $exists: true }, eventScope: { $exists: true } },
      { type: { $exists: true, $nin: scopes } },
      { type: { $exists: false }, eventScope: { $nin: scopes } },
    ],
  });
  if (invalidCount) {
    throw new Error(
      `${invalidCount} events have missing, invalid, or conflicting scope fields. Resolve them before migrating.`,
    );
  }

  return events.updateMany(
    { type: { $in: scopes }, eventScope: { $exists: false } },
    { $rename: { type: 'eventScope' } },
  );
}

async function run() {
  const { MONGO_HOST, MONGO_DB_NAME, MONGO_USER, MONGO_PASSWORD, NODE_ENV } =
    process.env;
  if (!MONGO_HOST || !MONGO_DB_NAME) {
    throw new Error('Set MONGO_HOST and MONGO_DB_NAME explicitly.');
  }
  if (NODE_ENV === 'production' && (!MONGO_USER || !MONGO_PASSWORD)) {
    throw new Error('Set MONGO_USER and MONGO_PASSWORD in production.');
  }
  const credentials =
    NODE_ENV === 'production'
      ? `${encodeURIComponent(MONGO_USER)}:${encodeURIComponent(MONGO_PASSWORD)}@`
      : '';
  const authSource = credentials ? '&authSource=admin' : '';
  await mongoose.connect(
    `mongodb://${credentials}${MONGO_HOST}/${MONGO_DB_NAME}?replicaSet=rs0${authSource}`,
  );
  const result = await migrateEventScope(mongoose.connection.db.collection('events'));
  console.log(`Migrated ${result.modifiedCount} events.`);
}

module.exports = migrateEventScope;

if (require.main === module) {
  run()
    .catch((error) => {
      console.error('Event scope migration failed:', error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await mongoose.disconnect();
    });
}
