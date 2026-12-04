import com.astraforge.engine.core.ProjectAnimation;
import com.astraforge.engine.core.ProjectAnimationLoader;
import com.astraforge.engine.core.ProjectScriptLoader;
import java.io.*;

/** Read both generated maximum mixed-scene assets using the actual Android loaders. */
class MaxMixedLoaderTest {
    public static void main(String[] args) throws Exception {
        DataInputStream animation=new DataInputStream(new BufferedInputStream(new FileInputStream(args[0])));
        ProjectAnimation.Node[] nodes;
        try {nodes=ProjectAnimationLoader.read(animation);} finally {animation.close();}
        if(nodes.length!=256)throw new AssertionError("Wrong node count");
        int animated=0;
        for(int i=0;i<nodes.length;i++) {
            if(nodes[i].keys.length!=0) {
                animated++;
                if(i<145 || nodes[i].keys.length!=64)throw new AssertionError("Bad animation "+i);
            }
        }
        if(animated!=111)throw new AssertionError("Wrong animation count");
        DataInputStream input=new DataInputStream(new BufferedInputStream(new FileInputStream(args[1])));
        ProjectScriptLoader.Script[] scripts;
        try {scripts=ProjectScriptLoader.read(input,nodes.length);} finally {input.close();}
        if(scripts.length!=16)throw new AssertionError("Wrong script count");
        int total=0;
        for(int i=0;i<scripts.length;i++) {
            if(scripts[i].node!=i || scripts[i].source.length!=16384 || scripts[i].source[0]!='f')
                throw new AssertionError("Bad script "+i);
            total+=scripts[i].source.length;
        }
        if(total!=262144)throw new AssertionError("Wrong total bytes");
        System.out.println("Maximum mixed-scene Android loaders: 256 nodes, 111 animations and 256 KiB scripts OK");
    }
}
