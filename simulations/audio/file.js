export function validateAudioFile(name, bytes, accepted) {
  const extension = name.toLowerCase().match(/\.[^.]+$/)?.[0];
  if (!accepted.includes(extension)) throw new Error(`Choose a ${accepted.join(" or ")} file.`);
  const startsWith = (text, offset = 0) => [...text].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
  const wav = extension === ".wav" && startsWith("RIFF") && startsWith("WAVE", 8);
  const mp3 = extension === ".mp3" && (startsWith("ID3") ||
    (bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2 && (bytes[1] & 0x18) !== 0x08 &&
      (bytes[2] & 0xf0) !== 0xf0 && (bytes[2] & 0x0c) !== 0x0c));
  if (!wav && !mp3) throw new Error("The file is not a supported WAV or MP3.");
}
