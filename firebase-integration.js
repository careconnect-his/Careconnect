
import {
  registerAccount,
  loginAccount,
  logoutAccount,
  watchAuth,
  createAppointment,
  getMyAppointments,
  getCurrentProfile,
  getDoctors
} from "./firebase-client.js";

const $ = (id) => document.getElementById(id);

const bn = () => window.ccIsBangla ? window.ccIsBangla() : true;
const message = (en, bangla) => bn() ? bangla : en;

let approvedDoctors = [];

function showError(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}

function showAuthScreen() {
  if ($("authScreen")) $("authScreen").hidden = false;
  if ($("loginForm")) $("loginForm").reset();

  showError("loginError", "");
  window.setAuthMode?.("login");

  if ($("roleSelect")) $("roleSelect").disabled = false;
}

// Load doctors from Firestore
async function refreshDoctorOptions(selectedId = "") {
  const select = $("formDoctor");
  if (!select) return;

  try {
    approvedDoctors = await getDoctors();

    select.innerHTML = "";

    if (!approvedDoctors.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = message(
        "No doctors available",
        "কোনো চিকিৎসক পাওয়া যায়নি"
      );
      select.appendChild(option);
      return;
    }

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = message(
      "Select a doctor",
      "চিকিৎসক নির্বাচন করুন"
    );
    select.appendChild(placeholder);

    approvedDoctors.forEach((doctor) => {
      const option = document.createElement("option");
      option.value = doctor.id;
      option.textContent =
        (doctor.name || doctor.email || "Doctor") +
        " - " +
        (doctor.specialty || "");
      select.appendChild(option);
    });

    if (selectedId && approvedDoctors.some(d => d.id === selectedId)) {
      select.value = selectedId;
    }

  } catch (error) {
    console.error("Could not load doctors:", error);

    select.innerHTML = "";

    const option = document.createElement("option");
    option.value = "";
    option.textContent = message(
      "Could not load doctors",
      "চিকিৎসকদের তালিকা লোড করা যায়নি"
    );

    select.appendChild(option);
  }
}

// Load patient appointments
async function loadAppointments() {
  try {
    const rows = await getMyAppointments();

    const mapped = rows.map((a) => ({
      id: a.id,
      patient: a.patientName || "Patient",
      doctor: a.doctorName || "Doctor",
      patientId: a.patientId,
      doctorId: a.doctorId,
      date: a.date,
      time: a.time,
      reason: a.reason || "",
      status: a.status || "pending"
    }));

    window.ccSetAppointments?.(mapped);

  } catch (error) {
    console.error("Could not load appointments:", error);
  }
}

// Successful login
function enterApp(user, profile) {
  window.ccFirebaseUser = user;
  window.ccFirebaseProfile = profile;

  window.ccSetFirebaseMode?.(true);

  window.completeLogin({
    name: profile.name || user.displayName || user.email,
    email: user.email,
    role: profile.role
  });

  loadAppointments();
}

// Login
$("loginForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  showError("loginError", "");

  const button = $("loginForm").querySelector(
    'button[type="submit"]'
  );

  if (button) button.disabled = true;

  try {
    const result = await loginAccount(
      $("loginEmail").value.trim(),
      $("loginPassword").value
    );

    enterApp(result.user, result.profile);

  } catch (error) {
    showError(
      "loginError",
      error.code === "auth/invalid-credential"
        ? message(
            "Email or password is incorrect.",
            "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।"
          )
        : error.message || message(
            "Login failed.",
            "লগইন করা যায়নি।"
          )
    );

  } finally {
    if (button) button.disabled = false;
  }
});

// Registration
$("registerForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  showError("registerError", "");

  const button = $("registerForm").querySelector(
    'button[type="submit"]'
  );

  if (button) button.disabled = true;

  try {
    const role = $("regRole").value;

    const user = await registerAccount({
      name: $("regName").value.trim(),
      email: $("regEmail").value.trim(),
      password: $("regPassword").value,
      role
    });

    if (role === "doctor") {
      await logoutAccount();

      showError(
        "registerError",
        message(
          "Account created. Administrator approval is required before doctor login.",
          "অ্যাকাউন্ট তৈরি হয়েছে। চিকিৎসক হিসেবে লগইনের আগে অ্যাডমিনের অনুমোদন প্রয়োজন।"
        )
      );

      window.setAuthMode?.("login");

    } else {
      const profile = await getCurrentProfile(user);

      if (!profile) {
        throw new Error("Account profile could not be loaded.");
      }

      enterApp(user, profile);
    }

  } catch (error) {
    showError(
      "registerError",
      error.code === "auth/email-already-in-use"
        ? message(
            "This email is already registered.",
            "এই ইমেইল দিয়ে আগে অ্যাকাউন্ট খোলা হয়েছে।"
          )
        : error.message || message(
            "Registration failed.",
            "অ্যাকাউন্ট তৈরি করা যায়নি।"
          )
    );

  } finally {
    if (button) button.disabled = false;
  }
});

// Logout
window.logout = async function () {
  try {
    if (window.ccFirebaseUser) {
      await logoutAccount();
    }
  } catch (error) {
    console.error("Logout error:", error);
  }

  window.ccFirebaseUser = null;
  window.ccFirebaseProfile = null;

  window.ccSetFirebaseMode?.(false);

  showAuthScreen();
};

// Appointment booking
$("appointmentForm")?.addEventListener(
  "submit",
  async (event) => {
    if (!window.ccFirebaseUser) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const submit = $("appointmentForm").querySelector(
      'button[type="submit"]'
    );

    if (submit) submit.disabled = true;

    try {
      const doctorId = $("formDoctor").value;

      const doctor = approvedDoctors.find(
        d => d.id === doctorId
      );

      if (!doctor) {
        throw new Error(
          message(
            "Please choose a doctor.",
            "অনুগ্রহ করে একজন চিকিৎসক নির্বাচন করুন।"
          )
        );
      }

      await createAppointment({
        doctorId,
        doctorName: doctor.name || doctor.email || "Doctor",
        date: $("formDate").value,
        time: $("formTime").value,
        reason: $("formReason").value
      });

      $("appointmentModal").style.display = "none";
      $("appointmentForm").reset();

      await loadAppointments();

      window.toast?.(
        message(
          "Appointment request saved.",
          "অ্যাপয়েন্টমেন্ট অনুরোধ সংরক্ষিত হয়েছে।"
        )
      );

    } catch (error) {
      console.error("Appointment error:", error);

      window.toast?.(
        error.message || message(
          "Could not save appointment.",
          "অ্যাপয়েন্টমেন্ট সংরক্ষণ করা যায়নি।"
        )
      );

    } finally {
      if (submit) submit.disabled = false;
    }
  },
  true
);

// Open appointment form
const originalOpenAppointmentModal =
  window.openAppointmentModal;

window.openAppointmentModal = async function (doctorNameOrId) {
  if (!window.ccFirebaseUser) {
    return originalOpenAppointmentModal?.(doctorNameOrId);
  }

  const patientField = $("formPatient");

  if (patientField) {
    patientField.value =
      window.ccFirebaseProfile?.name ||
      window.ccFirebaseUser.displayName ||
      "";

    patientField.readOnly = true;
  }

  await refreshDoctorOptions(doctorNameOrId || "");

  if ($("appointmentModal")) {
    $("appointmentModal").style.display = "flex";
  }
};

// Restore login session
watchAuth(async (user) => {
  if (!user) return;

  try {
    const profile = await getCurrentProfile(user);

    if (!profile) return;

    if (
      profile.role === "doctor" &&
      profile.approvalStatus !== "approved"
    ) {
      await logoutAccount();

      showAuthScreen();

      showError(
        "loginError",
        message(
          "Doctor account is awaiting administrator approval.",
          "চিকিৎসক অ্যাকাউন্টটি অ্যাডমিন অনুমোদনের অপেক্ষায় রয়েছে।"
        )
      );

      return;
    }

    enterApp(user, profile);

    if (profile.role === "patient") {
      await refreshDoctorOptions();
    }

  } catch (error) {
    console.error(
      "Could not restore Firebase session:",
      error
    );
  }
});
