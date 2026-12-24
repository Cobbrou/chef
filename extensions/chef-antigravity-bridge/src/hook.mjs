import { request } from "node:http";
import { text } from "node:stream/consumers";

const answer = (body) => process.stdout.write(body);

const refuse = () =>
  answer(
    JSON.stringify({ decision: "deny", reason: "Chef stopped before it could approve this." }),
  );

const input = await text(process.stdin);
const url = process.env.CHEF_ANTIGRAVITY_HOOKS;

if (url) {
  const sent = request(url, { method: "POST" }, (response) => {
    text(response).then((body) => (response.statusCode === 200 ? answer(body) : refuse()), refuse);
  });

  sent.on("error", refuse);
  sent.end(input);
} else refuse();
