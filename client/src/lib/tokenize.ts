const stopwords = new Set("a an and are as at be been but by can could did do does for from had has have how i if in into is it its just me my no not of on or our please so than that the their them then there these they this those to up us was we were what when where which who why will with would you your tell give show explain about kya hai hain ho hota hoti hote ko ka ki ke se me mein par aur ya ye yeh wo woh kaise kyun kyu kab kaun nahi nhi haan bhi kar karo kare karna mujhe mera meri hum tum aap ek isko iska uska toh to".split(" "));

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []).flatMap((word) => {
    if (word.length < 2 || stopwords.has(word)) return [];
    if (word.length > 5 && word.endsWith("ing")) return [word.slice(0, -3)];
    if (word.length > 4 && word.endsWith("ies")) return [`${word.slice(0, -3)}y`];
    if (word.length > 4 && word.endsWith("es")) return [word.slice(0, -2)];
    if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return [word.slice(0, -1)];
    return [word];
  });
}
