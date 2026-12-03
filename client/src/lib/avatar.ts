import { Avatar, Style } from "@dicebear/core";
import lorelei from "@dicebear/styles/lorelei.json";
import toonHead from "@dicebear/styles/toon-head.json";

type DiceBearOptions = NonNullable<ConstructorParameters<typeof Avatar>[1]>;

const loreleiStyle = new Style(lorelei);
const toonHeadStyle = new Style(toonHead);

const FEMALE_FIRST_NAMES = new Set([
  "sneha", "diya", "meera", "ananya", "priya", "neha", "pooja", "riya", "kavya",
  "shruti", "nisha", "aisha", "ayesha", "sara", "sarah", "elena", "maya", "emily",
  "sophia", "olivia", "emma", "chloe", "nina", "radha", "tara", "isha", "aditi",
  "divya", "anjali", "swati", "tanvi", "kirti", "muskan", "simran", "khushi",
  "shreya", "mansi", "nandini", "kriti", "sonal", "pallavi", "rashmi", "lakshmi",
  "kavita", "sunita", "anita", "geeta", "sita", "reema", "payal", "komal",
  "aakanksha", "akanksha", "nikita", "pragya", "bhavna", "mehak", "palak",
  "sanya", "sakshi", "garima", "richa", "roshni", "shilpa", "vidya", "asha",
  "zoya", "fatima", "hannah", "grace", "mia", "ava", "aria", "zara",
]);

const MALE_FIRST_NAMES = new Set([
  "vivek", "arjun", "aarav", "kabir", "rohan", "vikram", "kunal", "rahul", "aditya",
  "siddharth", "aman", "yash", "nikhil", "karthik", "varun", "pranav", "harsh",
  "dev", "sahil", "deepak", "manish", "ankit", "gaurav", "mohit", "abhishek",
  "aryan", "reyansh", "ishaan", "kartik", "nitin", "saurabh", "pankaj", "amit",
  "rohit", "sumit", "vishal", "akash", "ravi", "sandeep", "raj", "rajesh",
  "prashant", "shubham", "tushar", "utkarsh", "ayush", "raghav", "madhav",
  "alex", "daniel", "james", "lucas", "noah", "liam", "ethan", "david", "john",
]);

export function inferAvatarGender(
  name?: string | null,
  seed?: string | null
): "female" | "male" | "neutral" {
  const candidates = [name, seed].filter(Boolean) as string[];
  for (const raw of candidates) {
    const clean = raw.toLowerCase().trim();
    const first = clean.split(/[\s._-]+/)[0]?.replace(/[^a-z]/g, "") ?? "";
    if (!first) continue;
    if (FEMALE_FIRST_NAMES.has(first)) return "female";
    if (MALE_FIRST_NAMES.has(first)) return "male";
  }
  return "neutral";
}

export function avatarSvg(seed: string, size = 80, name?: string | null): string {
  const gender = inferAvatarGender(name, seed);
  const options: DiceBearOptions = {
    seed: seed.toLowerCase().trim() || "user",
    size,
    backgroundColor: ["#ffd5dc", "#ffdfba", "#fff1b8", "#c9f0d6", "#bfe3ff", "#d9ccff"],
    borderRadius: 50,
    ...(gender === "female"
      ? { beardProbability: 0, earringsProbability: 65 }
      : gender === "male"
        ? { earringsProbability: 0, hairAccessoriesProbability: 0 }
        : { beardProbability: 0 }),
  };

  return new Avatar(loreleiStyle, options).toString();
}

/** Transparent 3D-shaded ToonHead portrait bust for Mentor showcase cards. */
export function mentorIllustrationSvg(
  seed: string,
  size = 128,
  name?: string | null
): string {
  const gender = inferAvatarGender(name, seed);
  const options: DiceBearOptions = {
    seed: seed.toLowerCase().trim() || "mentor",
    size,
    hairColor: ["#2c1b18", "#724133", "#a55728"],
    ...(gender === "female"
      ? {
          beardProbability: 0,
          rearHairProbability: 100,
          rearHairVariant: ["longWavy", "longStraight", "shoulderHigh"],
          hairVariant: ["sideComed", "bun"],
          eyebrowsVariant: ["happy", "neutral"],
          eyesVariant: ["happy", "wide", "bow"],
          mouthVariant: ["smile", "laugh"],
          clothesVariant: ["turtleNeck", "openJacket", "dress", "tShirt"],
        }
      : gender === "male"
        ? {
            beardProbability: 45,
            beardVariant: ["chin", "fullBeard"],
            rearHairProbability: 0,
            hairVariant: ["undercut", "sideComed", "spiky"],
            eyebrowsVariant: ["happy", "neutral", "raised"],
            eyesVariant: ["happy", "wide"],
            mouthVariant: ["smile", "laugh"],
            clothesVariant: ["openJacket", "turtleNeck", "tShirt", "shirt"],
          }
        : {
            beardProbability: 0,
            eyebrowsVariant: ["happy", "neutral", "raised"],
            eyesVariant: ["happy", "wide"],
            mouthVariant: ["smile", "laugh"],
            clothesVariant: ["openJacket", "turtleNeck", "tShirt", "shirt"],
          }),
  };

  return new Avatar(toonHeadStyle, options).toString();
}
