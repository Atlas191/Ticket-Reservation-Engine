const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DECIMAL_RE = /^\d+(\.\d{1,2})?$/;

export function validateLogin({ email, password }) {
  const errors = {};
  const trimmedEmail = String(email || "").trim();
  if (!trimmedEmail) {
    errors.email = "Email is required.";
  } else if (!EMAIL_RE.test(trimmedEmail)) {
    errors.email = "Enter a valid email address.";
  }
  if (!password) {
    errors.password = "Password is required.";
  }
  return errors;
}

export function validateRegister({ email, password }) {
  const errors = {};
  const trimmedEmail = String(email || "").trim();
  if (!trimmedEmail) {
    errors.email = "Email is required.";
  } else if (!EMAIL_RE.test(trimmedEmail)) {
    errors.email = "Enter a valid email address.";
  }
  const pwd = String(password || "");
  if (pwd.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  } else if (pwd.length > 72) {
    errors.password = "Password must be 72 characters or fewer.";
  }
  return errors;
}

export function validateEventCreate({ name, venue, starts_at, rows, seats_per_row, price }) {
  const errors = {};
  const cleanName = String(name || "").trim();
  const cleanVenue = String(venue || "").trim();

  if (cleanName.length < 5 || cleanName.length > 100) {
    errors.name = "Event name must be between 5 and 100 characters.";
  }
  if (cleanVenue.length < 5 || cleanVenue.length > 150) {
    errors.venue = "Venue must be between 5 and 150 characters.";
  }

  if (!starts_at) {
    errors.starts_at = "Start date and time is required.";
  } else {
    const startDate = new Date(starts_at);
    if (Number.isNaN(startDate.getTime())) {
      errors.starts_at = "Enter a valid start date and time.";
    } else if (startDate.getTime() <= Date.now()) {
      errors.starts_at = "Start time must be in the future.";
    }
  }

  const rowNum = Number(rows);
  if (!Number.isInteger(rowNum) || rowNum < 1 || rowNum > 20) {
    errors.rows = "Rows must be a whole number between 1 and 20.";
  }

  const seatsNum = Number(seats_per_row);
  if (!Number.isInteger(seatsNum) || seatsNum < 5 || seatsNum > 50) {
    errors.seats_per_row = "Seats per row must be a whole number between 5 and 50.";
  }

  const priceStr = String(price ?? "").trim();
  const priceNum = Number(priceStr);
  if (!priceStr || !Number.isFinite(priceNum) || !DECIMAL_RE.test(priceStr)) {
    errors.price = "Enter a valid price with up to 2 decimal places.";
  } else if (priceNum <= 10) {
    errors.price = "Price must be greater than 10.";
  } else if (priceStr.replace(".", "").length > 10) {
    errors.price = "Price cannot exceed 10 total digits.";
  }

  return errors;
}
