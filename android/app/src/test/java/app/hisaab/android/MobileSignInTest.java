package app.hisaab.android;

import org.junit.Test;
import static org.junit.Assert.*;

public class MobileSignInTest {
    @Test public void challengeMatchesRfc7636() {
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
                MobileSignIn.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"));
        String a = MobileSignIn.newVerifier();
        assertTrue(MobileSignIn.validCode(a));
        assertNotEquals(a, MobileSignIn.newVerifier());
    }

    @Test public void rejectsExpiredOrAbsentLoginAttempts() {
        String verifier = MobileSignIn.newVerifier();
        assertTrue(MobileSignIn.pendingValid(verifier, 1000, 1001));
        assertFalse(MobileSignIn.pendingValid(null, 1000, 1001));
        assertFalse(MobileSignIn.pendingValid(verifier, 0, 1001));
        assertFalse(MobileSignIn.pendingValid(verifier, 1000, 999));
        assertFalse(MobileSignIn.pendingValid(verifier, 1000, 1000 + MobileSignIn.LOGIN_TTL_MS));
    }

    @Test public void acceptsOnlyExactAppCallback() {
        String id = "app.hisaab.android.debug";
        assertTrue(MobileSignIn.isCallback(id + "://auth/callback?code=abc", id));
        assertFalse(MobileSignIn.isCallback("app.hisaab.android://auth/callback", id));
        assertFalse(MobileSignIn.isCallback(id + "://auth.evil/callback", id));
        assertFalse(MobileSignIn.isCallback(id + "://evil@auth/callback", id));
        assertFalse(MobileSignIn.isCallback(id + "://auth:443/callback", id));
        assertFalse(MobileSignIn.isCallback(id + "://auth/callback#fragment", id));
        assertFalse(MobileSignIn.isCallback(id + "://auth/other", id));
        assertFalse(MobileSignIn.isCallback(null, id));
    }
}
