const address = process.env.CHEF_DAEMON_TCP?.trim();
const token = process.env.CHEF_DAEMON_TOKEN ?? "";
const publicUrl = process.argv[2];

if (!address || token.length < 32) {
  console.error("Set CHEF_DAEMON_TCP and CHEF_DAEMON_TOKEN (32+ characters) like the daemon does.");
  process.exit(1);
}

const url = publicUrl ?? `http://${address.startsWith(":") ? `127.0.0.1${address}` : address}`;

console.log(`chef://pair?env=${encodeURIComponent(url)}#${encodeURIComponent(token)}`);
