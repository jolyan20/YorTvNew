package sa.yourtv.v2.screensaver;

/** The household's own password, checked with the app's own Password:
 *  javac -encoding UTF-8 -d /tmp/pass android/app/src/main/java/sa/yourtv/v2/screensaver/Password.java tests/PasswordTest.java
 *  java -cp /tmp/pass sa.yourtv.v2.screensaver.PasswordTest */
final class PasswordTest {
    private static void same(Object got, Object want, String what) {
        if (!String.valueOf(got).equals(String.valueOf(want))) { System.out.println("FAIL " + what + ": " + got); System.exit(1); }
        System.out.println("PASS " + what);
    }

    public static void main(String[] a) throws Exception {
        String words = "بيت النخيل 7", kept = Password.make(words);
        same(Password.matches(kept, words), true, "the password opens");
        same(Password.matches(kept, "بيت النخيل 8") || Password.matches(kept, "") || Password.matches("", ""), false, "another one, or none, does not");
        same(Password.wellFormed(kept) && !kept.contains(words), true, "what is kept holds no word of it");
        same(kept.equals(Password.make(words)), false, "the same password is never kept the same way twice");
        same(Password.matches(kept, Password.clean(" بيت النخيل \u0667 ")), true, "Arabic digits and spaces around it make no difference");
        same(Password.clean("\u0661\u0662\u06F3\u06F4"), "1234", "both kinds of Arabic digits");
        same(Password.problem("abc12"), "short", "five characters are too few");
        same(Password.problem(new String(new char[65]).replace('\0', 'x')), "long", "sixty-five are too many");
        for (String w : new String[] {"123456", "987654", "111111", "112233", "abcdefg"}) same(Password.problem(w), "weak", w + " is refused");
        for (String w : new String[] {"نخلة1448", "740193", "beit-7"}) same(Password.problem(Password.clean(w)), "", w + " is fine");
        for (String w : new String[] {null, "", "x", "100000:zz:00", "0:" + kept.substring(7)}) same(Password.matches(w, words), false, "a damaged record opens nothing");
        System.out.println("\nall password tests passed");
    }
}
