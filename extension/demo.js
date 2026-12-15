const panel = document.querySelector("iframe");
for (const prop of document.querySelectorAll("article button")) {
  prop.addEventListener("click", () => {
    panel.contentWindow.postMessage(
      { type: "demo-pick", prop: prop.textContent },
      location.origin,
    );
    if (matchMedia("(max-width:780px)").matches)
      panel.scrollIntoView({ block: "start" });
  });
}
