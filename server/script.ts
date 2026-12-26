import "server-only";

// Hindi script for the words that decide a restriction. Safety rules read Latin letters only, so these are
// written the Hinglish way first. Other words pass through unchanged.
const hindiWords: Record<string, string> = {
  शाकाहारी: "shakahari", शाकाहार: "shakahari", वेज: "veg", वेजिटेरियन: "vegetarian", जैन: "jain", वीगन: "vegan",
  एलर्जी: "allergy", अलर्जी: "allergy", एलर्जिक: "allergic", मूंगफली: "mungfali", मूँगफली: "mungfali", मुंगफली: "mungfali",
  दूध: "doodh", दही: "dahi", डेयरी: "dairy", पनीर: "paneer", अंडा: "anda", अंडे: "ande", अण्डा: "anda", अण्डे: "ande",
  काजू: "kaju", बादाम: "badam", अखरोट: "akhrot", पिस्ता: "pista", नट्स: "nuts", मेवा: "nuts", मेवे: "nuts",
  झींगा: "jhinga", सोया: "soya", ग्लूटेन: "gluten", गेहूं: "wheat", गेहूँ: "wheat", मैदा: "maida", मछली: "fish",
  मांस: "meat", मीट: "meat", नहीं: "nahi", नही: "nahi", मत: "mat", बिना: "bina", खाता: "khata", खाती: "khati", खाते: "khate",
  चलेगा: "chalega", चाहिए: "chahiye", डालना: "daalna", और: "aur", या: "ya", मुझे: "mujhe", मैं: "main", से: "se", है: "hai", तक: "tak",
  दिक्कत: "dikkat", तकलीफ: "takleef", परेशानी: "pareshani", समस्या: "problem", प्रॉब्लम: "problem", रिएक्शन: "reaction", खुजली: "khujli", उल्टी: "ulti",
  शायद: "shayad", खाने: "khane", पीने: "peene",
};
export function latin(text: string) {
  return text
    .normalize("NFC")
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
    .replace(/[\u0900-\u0963\u0970-\u097F]+/g, (word) => hindiWords[word] ?? word);
}
