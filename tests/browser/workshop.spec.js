import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (err) => {
    throw err;
  });
});
test("mobile flight, sensor, comparison, saved controls and copied challenge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  await expect(page.locator("#score")).toContainText("6:06.9");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.locator("#drain").selectOption("camera");
  await page.locator("#copyRules").click();
  await page.locator("#reset").click();
  await expect(page.locator("#drain")).toHaveValue("timer");
  await page.locator("#pasteRules").click();
  await page.locator("#launch").click();
  await expect(page.locator("#status")).toHaveText("Challenge cleared");
  await expect(page.locator("#score")).toContainText("7:22.8");
  await expect(page.locator("#comparison")).toContainText("previous flight");
  await page.locator("#seek").fill("10");
  await expect(page.locator("#remaining")).toHaveText("1000 mL left");
  await page.locator("#save").click();
  await page.getByLabel("Blueprint name").fill("Photo valve");
  await page.getByText("Save copy").click();
  await page.locator("#share").click();
  const link = await page.getByLabel("Share link or code").inputValue();
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page.locator("#score")).toContainText("7:22.8");
  await expect(page.locator("#status")).toHaveText("Shared replay");
  await page.locator("#journal").click();
  await expect(page.locator("#contents")).toContainText(
    "A sensor took the controls",
  );
  await page.locator("#close").click();
  await page.locator("#library").click();
  await expect(page.locator("#contents")).toContainText("Photo valve");
  await page.getByText("Load & replay").click();
  await expect(page.locator("#launch")).toBeEnabled();
  await expect(page.locator("#drain")).toHaveValue("camera");
  await page.locator("#camera").uncheck();
  await expect(page.locator("#drain")).toHaveValue("off");
});

test("campus, animation and changed weather", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.locator("#mission").selectOption("campus");
  await expect(page.locator("#score")).toHaveText("Landed · 361 m away");
  await page.locator("#fill").fill("956");
  await page.locator("#launch").click();
  await expect(page.locator("#status")).toHaveText("Challenge cleared");
  await expect(page.locator("#play")).toHaveText("Pause");
  await page.locator("#play").click();
  await expect(page.locator("#play")).toHaveText("Resume");
  await page.locator('[data-page="weather"]').click();
  await page.locator("#reroll").click();
  await expect(page.locator("#seed")).not.toHaveValue("2830946963");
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
  await frame.locator("#share").click();
  await expect
    .poll(() => page.evaluate(() => window.share?.custom_id))
    .toMatch(/^[\w-]{46}$/);
  await page.evaluate(() => {
    document.querySelector("iframe").src +=
      "&custom_id=" + window.share.custom_id;
  });
  await expect(frame.locator("#status")).toHaveText("Shared replay");
  await expect(frame.locator("#score")).toContainText("6:06.9");
});
test("malformed share code gives a recoverable warning", async ({ page }) => {
  await page.goto("/#broken");
  await expect(page.locator("#notice")).toContainText("Could not read");
  await expect(page.locator("#launch")).toBeEnabled();
});

test("a busy server preserves edited water and timer for retry", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#launch")).toBeEnabled();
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
