// Compact layout for the X player card. The build appends this to the app
// bundle, so encoding and decoding are the same code as the main app.
const $ = (id) => document.getElementById(id);
const box = (className, ...children) => {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
};
const labelFor = (id) => document.querySelector(`label[for="${id}"]`);

// One sticky bar: logo, Encode/Decode, Clear, full app.
$('clear-session').textContent = 'Clear';
const links = box('mini-links', $('clear-session'), $('mini-full-app'));
document
  .querySelector('header')
  .replaceWith(
    box('mini-bar', document.querySelector('.wordmark'), document.querySelector('.tabs'), links),
  );

// Data on the left, picture on the right, password and button along the bottom.
const picture = $('encode-file').closest('.file-row'),
  methods = document.querySelector('.share-methods'),
  options = document.createElement('details'),
  optionsTitle = document.createElement('summary');
optionsTitle.textContent = 'Size & quality';
options.append(optionsTitle);
$('photo-quality-field').before(options);
options.append($('photo-quality-field'));
const syncOptions = () => (options.hidden = !$('method-jpeg').checked);
for (const radio of document.querySelectorAll('[name="image-method"]'))
  radio.addEventListener('change', syncOptions);
const guidance = $('password-help');
$('encode-inputs').append(
  box(
    'mini-columns',
    box(
      '',
      $('contact-qr-input'),
      $('contact-label'),
      $('contact-help'),
      $('contact'),
      $('contact-format'),
      $('paper-protection-help'),
    ),
    box('', labelFor('encode-file'), picture, $('encode-file-help'), methods),
  ),
  guidance,
  box('mini-submit', labelFor('encode-password'), $('encode-password'), $('encode-button')),
);
$('encode-password').placeholder = 'Optional';
const syncGuidance = () => (guidance.hidden = !$('encode-password').value);
$('encode-password').addEventListener('input', syncGuidance);
syncGuidance();

// A sandboxed frame without allow-forms never fires submit, so run the same
// handler from the button. Enter in a field also arrives here as a click.
for (const id of ['encode-form', 'decode-form', 'unlock-form']) {
  const form = $(id);
  form.querySelector('[type="submit"]').addEventListener('click', (event) => {
    event.preventDefault();
    if (form.reportValidity()) form.onsubmit(event);
  });
}

// Frames can also block downloads without telling the page.
if (window.self !== window.top) $('mini-save-help').hidden = false;

// Show results and errors that land below a short card.
for (const id of ['encode-result', 'decode-result', 'unlock-form'])
  new MutationObserver(() => {
    if (!$(id).hidden) $(id).scrollIntoView({ block: 'start' });
  }).observe($(id), { attributes: true, attributeFilter: ['hidden'] });
// The encoded picture has no height until it loads.
$('encoded-preview').addEventListener('load', () =>
  $('encode-result').scrollIntoView({ block: 'start' }),
);
new MutationObserver(() => {
  if ($('encode-status').dataset.kind === 'error')
    $('encode-status').scrollIntoView({ block: 'nearest' });
}).observe($('encode-status'), { attributes: true, attributeFilter: ['data-kind'] });

// Start on the simplest payload so the form is usable straight away.
const start = () => $('payload-lxmf').click();
$('clear-session').addEventListener('click', () => {
  syncOptions();
  syncGuidance();
  start();
});
start();
