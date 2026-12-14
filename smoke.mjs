import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const url = "http://127.0.0.1:5188/";
try {
  const user = async () => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    p.setDefaultTimeout(30000);
    p.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
    const name = "test" + randomUUID().slice(0, 8);
    await p.goto(url);
    await p.locator(".item b").first().waitFor();
    assert.equal(await p.locator(".item b").count(), 45);
    await p.screenshot({ path: ".local/catalog.png" });
    await p.getByText("Sign in", { exact: true }).click();
    await p.getByText("Create account", { exact: true }).click();
    for (const [k, v] of Object.entries({
      username: name,
      email: name + "@example.org",
      password: randomUUID(),
    }))
      await p.locator("[name=" + k + "]").fill(v);
    await p.locator(".dialog .primary").click();
    await p.getByText(name).waitFor();
    return p;
  };
  const a = await user();
  await a.locator(".library-nav").getByText("Debug lab").click();
  assert.equal(await a.locator(".item b").count(),15);
  await a.locator(".item b").first().click();
  await a.locator(".monaco-editor").first().waitFor();
  await a.locator(".view-line").first().waitFor();
  await a.screenshot({ path: ".local/editor.png" });
  await a.locator(".view-line").first().click();
  await a.keyboard.press("Control+a");
  await a.keyboard.insertText("print(0)");
  await a.getByText("Submit",{exact:true}).click();
  await a.getByText("Find a counterexample").click({timeout:120000});
  await a.getByText("Verified counterexample").waitFor({timeout:120000});
  await a.getByText("Reveal next hint").click();
  console.log("Debug report and hints passed");
  await a.locator(".view-line").first().click();
  await a.keyboard.press("Control+a");
  await a.keyboard.insertText(
    "a=list(map(int,input().split()))\nt=int(input())\nprint(*next((i,j) for i in range(len(a)) for j in range(i+1,len(a)) if a[i]+a[j]==t))",
  );
  await a.getByText("Submit", { exact: true }).click();
  await a.getByText(/4\/4 passed/).waitFor({ timeout: 120000 });
  console.log("Submission accepted");
  await a.locator('[title="Start pair programming"]').click();
  await a.waitForURL("**/?room=*");
  const b = await user();
  await b.goto(a.url());
  await b.getByText(/· 2$/).first().waitFor();
  await b.locator(".monaco-editor").first().waitFor();
  await a.locator(".view-line").first().click();
  await a.keyboard.press("Control+a");
  await a.keyboard.type("# shared text");
  await b
    .locator(".view-lines")
    .getByText("shared text", { exact: false })
    .first()
    .waitFor();
  console.log("Pair editing verified");
  await a.getByText("Chat", { exact: true }).click();
  await b.getByText("Chat", { exact: true }).click();
  await a.locator("[name=text]").fill("chat received");
  await a.locator("[name=text]").press("Enter");
  await b.getByText("chat received", { exact: false }).first().waitFor();
  console.log("Chat verified");
} finally {
  await browser.close();
}
