import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (err) => {
    throw err;
  });
});
async function sample(page, name = "Leaky bottle") {
  await page.locator("#library").click();
  await page.getByRole("button", { name, exact: true }).click();
}
async function accept(page, ...keys) {
  await page.locator("#contracts").click();
  for (const key of keys) await page.locator("#contract-" + key).check();
  await page.getByText("Apply goals").click();
}
test("empty mobile bench opens without launching, saves a cluster and keeps revisions", async ({
  page,
}) => {
  let flights = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/flight")) flights++;
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  await expect(page.locator("#add")).toBeEnabled();
  await expect(page.locator("#launch")).toBeDisabled();
  await expect(page.locator("#size")).toHaveValue("");
  await expect(page.locator("#equipment input:checked")).toHaveCount(0);
  await expect(page.locator("#flight")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.locator("#add").click();
  await page
    .locator("#contents button")
    .filter({ hasText: "55 inches" })
    .click();
  await page.locator("#count").fill("3");
  await page.locator("#fill").fill("300");
  await page.locator("#save").click();
  await page.getByLabel("Design name").fill("School cluster");
  await page.getByText("Save to hangar").click();
  await page.locator("#count").fill("4");
  await page.locator("#save").click();
  await page.getByText("Save to hangar").click();
  await page.reload();
  await expect(page.locator("#size")).toHaveValue("");
  await page.locator("#library").click();
  await expect(page.locator("#contents")).toContainText("Revision 2");
  await page
    .locator(".log")
    .filter({ hasText: "Revision 1" })
    .getByText("Duplicate")
    .click();
  await expect(page.locator("#count")).toHaveValue("3");
  await expect(page.locator("#fill")).toHaveValue("300");
  expect(flights).toBe(0);
  await page.locator("#launch").click();
  await expect(page.locator("#status")).toHaveText("Free flight");
  await expect(page.locator("#results")).toContainText("Cluster flight");
  await page.locator("#return").click();
  await page.locator("#reset").click();
  await page.getByText("Clear hardware").click();
  await expect(page.locator("#size")).toHaveValue("");
});
test("contracts can be stacked or removed without changing the rig or conditions", async ({
  page,
}) => {
  await page.goto("/");
  await sample(page);
  await page.locator("#drain").selectOption("camera");
  await page.locator("#copyRules").click();
  await page.locator("#drain").selectOption("off");
  await page.locator("#pasteRules").click();
  await accept(page, "sunset", "free");
  await expect(page.locator("#drain")).toHaveValue("camera");
  await expect(page.locator("#place")).toContainText("17:59:29");
  await page.locator("#launch").click();
  await expect(page.locator("#status")).toHaveText("2 / 2 goals met");
  await expect(page.locator("#score")).toContainText("7:22.8");
  await page.locator("#seek").fill("10");
  await expect(page.locator("#remaining")).toHaveText("1000 mL left");
  await page.locator("#contracts").click();
  await page.getByText("Fly without goals").click();
  await expect(page.locator("#drain")).toHaveValue("camera");
  await page.locator("#launch").click();
  await expect(page.locator("#status")).toHaveText("Free flight");
  await expect(page.locator("#comparison")).toContainText("previous flight");
  await expect(page.locator("#lesson")).toContainText("7:22.8");
  await page.locator("#photo").click();
  await expect(page.locator(".picture")).toBeVisible();
  await page.locator("#close").click();
  await page.locator("#share").click();
  const link = await page.getByLabel("Share link or code").inputValue();
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page.locator("#status")).toHaveText("Shared replay");
  await page.locator("#journal").click();
  await expect(page.locator("#contents")).toContainText("2 flights");
  await expect(page.locator("#contents")).toContainText(
    "A sensor took the controls",
  );
  await page.locator("#close").click();
  await page.locator('[data-page="payload"]').click();
  await page.locator("#camera").uncheck();
  await expect(page.locator("#drain")).toHaveValue("off");
});
test("edit the launch pad, investigate a marine layer and unlock a signal", async ({
  page,
}) => {
  await page.goto("/");
  await sample(page, "Weather station");
  await expect(page.locator("#vent option[value=wind]")).toBeDisabled();
  await page.locator("#pad").click();
  await page.locator("#site").selectOption("tromso");
  await page.locator("#date").fill("2026-06-21");
  await expect(page.locator("#when")).toContainText("Midnight sun");
  await page.locator("#time").fill("23:10:05");
  await page.locator("#profile").selectOption("marine");
  await page.getByText("Set launch").click();
  await expect(page.locator("#vent")).toHaveValue("altitude");
  await page.locator("#launch").click();
  await expect(page.locator("#results")).toContainText("Temperature inversion");
  await expect(page.locator("#results")).toContainText("Research unlocked");
  await page.locator("#return").click();
  await expect(page.locator("#vent option[value=wind]")).toBeEnabled();
  await page.locator("#vent").selectOption("wind");

  await page.locator("#pad").click();
  await expect(page.locator("#time")).toHaveValue("23:10:05");
  await page.locator("#cancelPad").click();
  await page.locator("#research").click();
  await expect(page.locator("#contents")).toContainText(
    "Wind switch · Available",
  );
});
test("campus, animation and changed weather", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await sample(page, "School photographer");
  await accept(page, "campus");
  await page.locator("#launch").click();
  await expect(page.locator("#score")).toHaveText("Landed · 361 m away");
  await page.locator("#fill").fill("956");
  await page.locator("#launch").click();
  await expect(page.locator("#status")).toHaveText("1 / 1 goals met");
  await expect(page.locator("#play")).toHaveText("Pause");
  await page.locator("#play").click();
  await expect(page.locator("#play")).toHaveText("Resume");
  await page.locator("#padQuick").click();
  await page.locator("#reroll").click();
  await expect(page.locator("#seed")).not.toHaveValue("2830946963");
  await page.getByText("Set launch").click();
  await page.locator("#launch").click();
  await expect(page.locator("#comparison")).toContainText("different weather");
});
test("real SDK in an iframe with a simulated Discord host and shared replay", async ({
  page,
}) => {
  await page.route("**/host", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<script>
 window.addEventListener("message",event=>{
 const [op,body]=event.data
 const reply=payload=>event.source.postMessage([1,payload],event.origin)
 if(op===0){
   window.handshake=body
   reply({cmd:"DISPATCH",evt:"READY",nonce:null,data:{v:1,config:{api_endpoint:"local",environment:"test"}}})
 }
 if(op===1&&body.cmd==="SHARE_LINK"){
   window.share=body.args
   reply({cmd:body.cmd,evt:null,nonce:body.nonce,data:{success:true}})
 }
 })
 </script><iframe width="360" height="720" src="/?frame_id=abc&instance_id=test&platform=mobile&mobile_app_version=300.0"></iframe>`,
    }),
  );
  await page.goto("/host");
  const frame = page.frameLocator("iframe");
  await expect(frame.locator("#platform")).toHaveText("Discord Activity");
  expect(await page.evaluate(() => window.handshake.client_id)).toBe(
    "123456789123456789",
  );
  await expect(frame.locator("#size")).toHaveValue("");
  expect(
    await frame
      .locator("#library")
      .evaluate((el) => el.getBoundingClientRect().top),
  ).toBeGreaterThanOrEqual(62);
  await frame.locator("#library").click();
  await frame.getByText("Leaky bottle", { exact: true }).click();
  await frame.locator("#launch").click();
  await expect(frame.locator("#status")).toHaveText("Free flight");
  await frame.locator("#share").click();
  await expect
    .poll(() => page.evaluate(() => window.share?.custom_id))
    .toMatch(/^[\w-]{56}$/);
  await page.evaluate(() => {
    document.querySelector("iframe").src +=
      "&custom_id=" + window.share.custom_id;
  });
  await expect(frame.locator("#status")).toHaveText("Shared replay");
  await expect(frame.locator("#lesson")).toContainText("6:06.9");
});
test("malformed share code gives a recoverable warning", async ({ page }) => {
  await page.goto("/#broken");
  await expect(page.locator("#notice")).toContainText("Could not read");
  await expect(page.locator("#launch")).toBeDisabled();
});

test("a busy server preserves edited water and timer for retry", async ({
  page,
}) => {
  await page.goto("/");
  await sample(page);
  await page.locator('[data-page="rig"]').click();
  await page.locator("#water").fill("");
  await page.locator("#water").fill("750");
  await page.locator('[data-page="signals"]').click();
  await expect(page.locator("#drain")).toHaveValue("timer");
  await page.locator("#drainValue").fill("72");
  await page.route("**/api/flight", (route) => route.fulfill({ status: 503 }));
  await page.locator("#launch").click();
  await expect(page.locator("#notice")).toContainText("busy");
  await expect(page.locator("#drainValue")).toHaveValue("72");
  await expect(page.locator("#water")).toHaveValue("750");
});
test("legacy challenge replays without awarding progress", async ({ page }) => {
  await page.goto("/#AAEAAQAFAAAAAwZAA-gArwPoVmgT2AACAB4AeAAAAAAACg");
  await expect(page.locator("#score")).toContainText("6:06.9");
  await expect(page.locator("#status")).toHaveText("Shared replay");
  await page.locator("#journal").click();
  await expect(page.locator("#contents")).toContainText(
    "0 flights · 0 discoveries",
  );
});
