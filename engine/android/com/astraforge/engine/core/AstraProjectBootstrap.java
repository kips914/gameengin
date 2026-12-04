package com.astraforge.engine.core;
/** Hook replaced by the project builder in its isolated build directory. */
public final class AstraProjectBootstrap {
    private AstraProjectBootstrap() {}
    public static boolean scriptsPresent() {return false;}
    public static void apply(AstraEngine engine) { }
}
