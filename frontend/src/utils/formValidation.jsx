export const MANDATORY_FIELD_ERROR = "This field is MANDATORY";

export function validateMandatoryFields(fields) {
  const errors = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined || String(value).trim() === "") {
      errors[key] = MANDATORY_FIELD_ERROR;
    }
  }
  return errors;
}

export function FieldError({ message }) {
  if (!message) return null;
  return (
    <p className="field-mandatory-error" role="alert">
      {message}
    </p>
  );
}
