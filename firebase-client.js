// CareConnect Firebase client. Academic prototype only; do not store real patient data.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged, updateProfile
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, collection, addDoc,
  query, where, getDocs, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export async function registerAccount({ name, email, password, role }) {
  if (!["patient", "doctor"].includes(role)) throw new Error("Invalid account role.");
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await updateProfile(credential.user, { displayName: name });
    await setDoc(doc(db, "users", credential.user.uid), {
      uid: credential.user.uid, name, email, role,
      approvalStatus: role === "doctor" ? "pending" : "approved",
      createdAt: serverTimestamp()
    });
    return credential.user;
  } catch (error) {
    // Avoid leaving an authenticated account with no Firestore profile.
    await signOut(auth);
    throw error;
  }
}

export async function loginAccount(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  const snap = await getDoc(doc(db, "users", credential.user.uid));
  if (!snap.exists()) {
    await signOut(auth);
    throw new Error("Account profile not found. Contact the administrator.");
  }
  const profile = snap.data();
  if (profile.role === "doctor" && profile.approvalStatus !== "approved") {
    await signOut(auth);
    throw new Error("Doctor account is awaiting administrator approval.");
  }
  return { user: credential.user, profile };
}

export async function logoutAccount() { return signOut(auth); }
export async function getCurrentProfile(user = auth.currentUser) {
  if (!user) return null;
  const snap = await getDoc(doc(db, "users", user.uid));
  return snap.exists() ? snap.data() : null;
}
export function watchAuth(callback) { return onAuthStateChanged(auth, callback); }

export async function getApprovedDoctors() {
  const q = query(collection(db, "users"), where("role", "==", "doctor"), where("approvalStatus", "==", "approved"));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function createAppointment({ doctorId, doctorName, date, time, reason }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");
  if (!doctorId) throw new Error("Please select an approved doctor.");
  const profile = await getCurrentProfile(user);
  if (!profile || profile.role !== "patient") throw new Error("Only patient accounts can request appointments.");
  return addDoc(collection(db, "appointments"), {
    patientId: user.uid,
    patientName: profile.name || user.displayName || user.email,
    doctorId, doctorName, date, time, reason: reason || "",
    status: "pending", createdAt: serverTimestamp()
  });
}

export async function getMyAppointments() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");
  const profile = await getCurrentProfile(user);
  if (!profile) throw new Error("Account profile not found.");
  const field = profile.role === "doctor" ? "doctorId" : "patientId";
  const q = query(collection(db, "appointments"), where(field, "==", user.uid));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
export async function getDoctors() {
  const q = query(
    collection(db, "doctors"),
    where("available", "==", true)
  );

  const snap = await getDocs(q);

  return snap.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  }));
}
