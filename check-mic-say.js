// A functional check of the page's own mic-status code, with a stubbed speech
// recogniser: this is the exact path that used to leave «بسمعك…» on screen.
const fs = require("fs");
const { JSDOM } = require("/tmp/jsd/node_modules/jsdom");

const html = fs.readFileSync("/workspace/tom-chat/index.html", "utf8");
const results = [];
function check(name, ok, detail) {
  results.push((ok ? "PASS " : "FAIL ") + name + (detail ? "  [" + detail + "]" : ""));
}

const dom = new JSDOM(html, {
  runScripts: "dangerously",
  pretendToBeVisual: true,
  url: "https://tomdev920.github.io/tom-chat/",
  beforeParse(win) {
    win.fetch = () => new Promise(() => {});          // the worker is never called here
    win.HTMLMediaElement.prototype.play = () => Promise.resolve();
    win.HTMLMediaElement.prototype.pause = () => {};
    win.HTMLMediaElement.prototype.load = () => {};
    win.__instances = [];
    function FakeSR() {
      const self = this;
      this.lang = ""; this.interimResults = false; this.continuous = false; this.maxAlternatives = 1;
      this.start = function () { win.__instances.push(self); };
      this.stop = function () { if (self.onend) self.onend(); };
    }
    win.SpeechRecognition = FakeSR;
    win.webkitSpeechRecognition = FakeSR;
    Object.defineProperty(win, "isSecureContext", { value: true });
    win.matchMedia = win.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));
  },
});

const win = dom.window;
const doc = win.document;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function micSayText() {
  const n = doc.querySelector(".mic-say");
  return n ? n.textContent.trim() : "";
}

(async () => {
  await sleep(600);
  const mic = doc.querySelector('.mic[data-mic="home"]');
  const form = doc.getElementById("homeForm");
  const input = doc.getElementById("homeInput");
  if (!mic || !form || !input) { console.log("MISSING mic/form/input"); process.exit(1); }

  // 1. clicking the mic shows the line, and only while the mic is open
  mic.click();
  await sleep(50);
  check("mic click shows «بسمعك…»", micSayText() === "بسمعك…", JSON.stringify(micSayText()));

  // 2. recognition ends with a result: the line must go
  const inst = win.__instances[win.__instances.length - 1];
  if (!inst) { check("recogniser started", false); }
  else {
    inst.onresult && inst.onresult({ resultIndex: 0, results: [{ 0: { transcript: "اختبار" }, isFinal: true }] });
    inst.onend && inst.onend();
    await sleep(50);
    check("recognition ends -> line cleared", micSayText() === "", JSON.stringify(micSayText()));
    check("the words landed in the field", input.value.indexOf("اختبار") >= 0, JSON.stringify(input.value));
  }

  // 3. an error message shows and then clears on its own
  console.log("instances so far:", win.__instances.length, "| mic in document:", doc.contains(mic), "| secure:", win.isSecureContext);
  mic.click();
  await sleep(80);
  const inst2 = win.__instances[win.__instances.length - 1];
  if (!inst2) { check("second recogniser started", false); }
  else inst2.onerror && inst2.onerror({ error: "no-speech" });
  await sleep(50);
  check("error shows a message", micSayText().length > 0, JSON.stringify(micSayText()));
  await sleep(5200);
  check("error message clears by itself", micSayText() === "", JSON.stringify(micSayText()));

  // 4. sending a message while the line is up clears it at once
  mic.click();
  await sleep(50);
  check("line is up before sending", micSayText() === "بسمعك…", JSON.stringify(micSayText()));
  input.value = "تجربة";
  form.dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
  await sleep(100);
  check("send clears the line", micSayText() === "", JSON.stringify(micSayText()));

  // 5. a screen change never carries the line
  mic.click();
  await sleep(50);
  const back = doc.getElementById("btnBack");
  if (back) { back.click(); await sleep(100); }
  check("screen change clears the line", micSayText() === "", JSON.stringify(micSayText()));

  console.log(results.join("\n"));
  const failed = results.filter((r) => r.startsWith("FAIL")).length;
  console.log(failed ? "FAILURES: " + failed : "ALL PASS");
  process.exit(failed ? 1 : 0);
})();
