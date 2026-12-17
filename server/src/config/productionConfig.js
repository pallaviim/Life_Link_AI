const PLACEHOLDER_SECRETS = new Set([
  'demo-secret-change-me',
  'replace-this-in-production',
  'changeme',
  'change-me'
]);

export function productionConfigurationErrors(env = process.env) {
  if (env.DEMO_MODE !== 'false') return [];

  const errors = [];
  const secret = String(env.JWT_SECRET || '');
  if (secret.length < 32 || PLACEHOLDER_SECRETS.has(secret.toLowerCase())) {
    errors.push('Set a unique JWT_SECRET with at least 32 characters.');
  }

  const origins = String(env.CORS_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (!origins.length || origins.some(value => {
    try {
      const parsed = new URL(value);
      return value === '*' || parsed.protocol !== 'https:' || parsed.origin !== value;
    } catch {
      return true;
    }
  })) {
    errors.push('Set CORS_ORIGINS to one or more exact HTTPS frontend origins.');
  }

  const uri = String(env.MONGODB_URI || '');
  let mongo;
  try {
    if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) throw new Error('invalid scheme');
    const normalized = uri.replace(/^mongodb\+srv:/i, 'https:').replace(/^mongodb:/i, 'http:');
    mongo = new URL(normalized);
  } catch {
    errors.push('Set MONGODB_URI to a valid non-demo MongoDB connection string.');
  }

  if (mongo) {
    const isSrv = /^mongodb\+srv:/i.test(uri);
    const tls = isSrv || ['true', '1'].includes((mongo.searchParams.get('tls') || mongo.searchParams.get('ssl') || '').toLowerCase());
    const hasCredentials = Boolean(mongo.username && mongo.password);
    const hasExternalAuth = Boolean(mongo.searchParams.get('authMechanism'));
    if (!tls) errors.push('MONGODB_URI must use mongodb+srv or explicitly enable TLS.');
    if (!hasCredentials && !hasExternalAuth) errors.push('MONGODB_URI must configure database authentication.');
    if (/^(localhost|127\.0\.0\.1|::1)$/i.test(mongo.hostname)) errors.push('MONGODB_URI must not point to a loopback development database.');
  }

  return errors;
}

export function assertProductionConfiguration(env = process.env) {
  const errors = productionConfigurationErrors(env);
  if (errors.length) throw new Error(`Production configuration is incomplete: ${errors.join(' ')}`);
}
