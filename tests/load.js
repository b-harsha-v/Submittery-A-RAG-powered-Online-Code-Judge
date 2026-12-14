import http from "k6/http";
import { check, sleep } from "k6";
export const options = {
  vus: 2,
  iterations: 20,
  thresholds: { checks: ["rate==1"] },
};
export default function () {
  const r = http.get("http://web:3000/api/problems", {
    headers: { Host: "127.0.0.1:5188" },
  });
  check(r, {
    "catalog has 45 rows": (r) => r.status === 200 && r.json().length === 45,
  });
  sleep(0.3);
}
