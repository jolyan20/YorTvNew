package sa.yourtv.v2.screensaver;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.Normalizer;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * The household's own password for the phone page, in place of the TV's 6-digit PIN. Only a slow, salted hash of it is kept
 * («rounds:salt:hash»), so nobody can read it back, not from the TV's settings either. Nothing of Android in this file:
 * tests/PasswordTest.java runs it as it is.
 */
final class Password {
    static final int MIN = 6, MAX = 64;
    private static final int ROUNDS = 100_000;

    private Password() {}

    /** the same password however a phone's keyboard writes it: Arabic digits as 0-9, one form for each letter, no spaces around */
    static String clean(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFC).trim().toCharArray())
            b.append(c >= '\u0660' && c <= '\u0669' ? (char) (c - '\u0660' + '0') : c >= '\u06F0' && c <= '\u06F9' ? (char) (c - '\u06F0' + '0') : c);
        return b.toString();
    }

    /** why a (cleaned) password is refused: «short», «long», «weak» (123456, 987654, 112233, aaaaaa); "" when it is fine */
    static String problem(String p) {
        if (p.length() < MIN) return "short";
        if (p.length() > MAX) return "long";
        boolean up = true, down = true;
        java.util.Set<Character> kinds = new java.util.HashSet<>();
        for (char c : p.toCharArray()) kinds.add(c);
        for (int i = 1; i < p.length(); i++) { up &= p.charAt(i) == p.charAt(i - 1) + 1; down &= p.charAt(i) == p.charAt(i - 1) - 1; }
        return up || down || kinds.size() < 4 ? "weak" : "";
    }

    static String make(String p) throws Exception {
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        return ROUNDS + ":" + hex(salt) + ":" + hex(hash(p, salt, ROUNDS));
    }

    static boolean wellFormed(String kept) {
        return kept != null && kept.matches("[1-9][0-9]{4,6}:[0-9a-f]{32}:[0-9a-f]{64}");
    }

    static boolean matches(String kept, String given) {
        if (!wellFormed(kept) || given.isEmpty() || given.length() > MAX) return false;
        try {
            String[] k = kept.split(":");
            return MessageDigest.isEqual(hex(hash(given, bytes(k[1]), Integer.parseInt(k[0]))).getBytes(StandardCharsets.US_ASCII), k[2].getBytes(StandardCharsets.US_ASCII));
        } catch (Exception e) {
            return false;
        }
    }

    private static byte[] hash(String p, byte[] salt, int rounds) throws Exception {
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(new PBEKeySpec(p.toCharArray(), salt, rounds, 256)).getEncoded();
    }

    private static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x));
        return s.toString();
    }

    private static byte[] bytes(String hex) {
        byte[] b = new byte[hex.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
        return b;
    }
}
