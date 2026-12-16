// Helpers for reading XEP-0004 data forms embedded in MUC stanzas.
//
// Kept separate from the plugin so the field-reading rules can be unit tested
// without a browser.

const FORMS_NS = 'jabber:x:data';

/**
 * Collect the fields of a `jabber:x:data` form element.
 *
 * @param {Element|undefined} form
 * @returns {Element[]}
 */
export function formFields(form) {
  if (!form) return [];
  return Array.from(form.getElementsByTagNameNS(FORMS_NS, 'field'));
}

/**
 * Read a single field value from a data form.
 *
 * A `list-single` field nests a `<value>` inside every `<option>`, so taking the
 * first `<value>` descendant yields an option value (typically the first one)
 * rather than the field's own value. Only the field's direct `<value>` child is
 * the field value.
 *
 * @param {Element|undefined} form
 * @param {string} name
 * @returns {string|undefined}
 */
export function formFieldValue(form, name) {
  const field = formFields(form).find(
    (candidate) => candidate.getAttribute('var') === name,
  );
  if (!field) return undefined;
  const own = Array.from(field.children ?? []).find(
    (child) => child.localName === 'value' && child.namespaceURI === FORMS_NS,
  );
  return own?.textContent ?? undefined;
}
