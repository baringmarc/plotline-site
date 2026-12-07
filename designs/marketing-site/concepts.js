const contactCard = document.querySelector("[data-contact-preview]");

contactCard.innerHTML = `
  <form class="contact-preview" method="dialog" autocomplete="off">
    <p class="contact-caption">Form preview. Use sample details. This form sends nothing.</p>
    <fieldset class="contact-step">
      <legend>1 of 2 · Your venue</legend>
      <label class="wide">Venue name <input name="venueName" required minlength="2" maxlength="80" placeholder="e.g. Example Courts"></label>
      <label>City or town <input name="location" required minlength="2" maxlength="120" placeholder="e.g. Cebu City"></label>
      <label>Number of courts <input name="courts" type="number" min="1" max="50" required placeholder="e.g. 3"></label>
    </fieldset>
    <fieldset class="contact-step" hidden disabled>
      <legend>2 of 2 · How to reach you</legend>
      <label>First name <input name="firstName" required maxlength="60"></label>
      <label>Last name <input name="lastName" required maxlength="60"></label>
      <label>Email <input name="email" type="email" required maxlength="254"></label>
      <label>Mobile number <input name="phone" type="tel" required placeholder="09XX XXX XXXX"></label>
      <details class="optional-fields">
        <summary>Add optional details</summary>
        <label>Facebook page <input name="facebook" maxlength="200" placeholder="facebook.com/yourvenue"></label>
        <label>Anything we should know? <textarea name="message" maxlength="1000" rows="3"></textarea></label>
      </details>
      <label class="consent"><input name="consent" type="checkbox" required><span>You may contact me about Plotline. I’ve read the <a href="https://plotline.fit/privacy">privacy notice</a>.</span></label>
    </fieldset>
    <div class="contact-actions">
      <button class="button outline" type="button" hidden>Back</button>
      <button class="button primary" type="submit">Continue</button>
    </div>
  </form>
  <div class="preview-result" hidden>
    <h3 tabindex="-1">Thanks for trying the preview.</h3>
    <p>For a real inquiry, use the live Plotline contact form.</p>
    <a class="text-link" href="https://plotline.fit/#contact">Open the live contact form</a>
  </div>`;

const form = contactCard.querySelector("form");
const [venueStep, contactStep] = form.querySelectorAll("fieldset");
const back = form.querySelector('[type="button"]');
const next = form.querySelector('[type="submit"]');
const result = contactCard.querySelector(".preview-result");

function showContactStep(isContactStep) {
  venueStep.hidden = venueStep.disabled = isContactStep;
  contactStep.hidden = contactStep.disabled = !isContactStep;
  back.hidden = !isContactStep;
  next.textContent = isContactStep ? "Preview confirmation" : "Continue";
  const activeStep = isContactStep ? contactStep : venueStep;
  activeStep.querySelector("input").focus();
}

back.addEventListener("click", () => showContactStep(false));
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!venueStep.hidden) {
    showContactStep(true);
    return;
  }
  form.reset();
  form.hidden = true;
  result.hidden = false;
  result.querySelector("h3").focus();
});

const workflow = document.querySelector("[data-workflow]");
if (workflow) {
  const controls = [...workflow.querySelectorAll("button[aria-controls]")];
  function selectWorkflow(button) {
    for (const control of controls) {
      const selected = control === button;
      control.setAttribute("aria-pressed", String(selected));
      document.getElementById(control.getAttribute("aria-controls")).hidden = !selected;
    }
  }
  for (const control of controls) {
    control.addEventListener("click", () => selectWorkflow(control));
  }
}
