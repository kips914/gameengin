import com.astraforge.engine.core.ProjectAnimation;
import com.astraforge.engine.core.ProjectAnimationLoader;
import java.io.*;
import java.nio.ByteBuffer;

/** Host test of generated maximum-size data and corrupt asset rejection. */
class AnimationLoaderTest {
    static ProjectAnimation.Node[] read(byte[] data) throws IOException {
        return ProjectAnimationLoader.read(new DataInputStream(new ByteArrayInputStream(data)));
    }
    static void bad(byte[] data) throws IOException {
        try {read(data);throw new AssertionError("Accepted corrupt asset");} catch(IOException expected) {}
    }
    static byte[] changed(byte[] data,int offset,int value) {
        byte[] copy=data.clone();ByteBuffer.wrap(copy).putInt(offset,value);return copy;
    }
    public static void main(String[] args) throws Exception {
        File file=new File(args[0]);byte[] data=new byte[(int)file.length()];
        DataInputStream in=new DataInputStream(new FileInputStream(file));in.readFully(data);in.close();
        ProjectAnimation.Node[] nodes=read(data);
        if(nodes.length!=256 || nodes[255].keys.length!=64 || nodes[0].keys[0].scale[0]!=.01f)throw new AssertionError("Incorrect size or bounds");
        double expected=(255*64+63)/31.12345;
        if(Math.abs(nodes[255].keys[63].position[0]-(float)(expected%999))>1e-5 || nodes[255].keys[63].time!=1)throw new AssertionError("Incorrect key data");
        ProjectAnimation javaAnim=new ProjectAnimation(nodes,false),nativeAnim=new ProjectAnimation(nodes,true);
        for(double delta:new double[]{.25,.26,.49,2}) {
            javaAnim.update(delta);nativeAnim.update(delta);
            for(int i=0;i<256;i++)for(int j=0;j<16;j++)
                if(Math.abs(javaAnim.world[i][j]-nativeAnim.world[i][j])>0.005f)throw new AssertionError("JNI mismatch "+i+" "+j);
        }
        bad(changed(data,0,0));bad(changed(data,4,257));bad(changed(data,8,0));
        bad(changed(data,12,0x7fc00000));bad(changed(data,36,0));
        bad(changed(data,57,65));
        byte[] badLoop=data.clone();badLoop[56]=2;bad(badLoop);
        byte[] badTime=data.clone();ByteBuffer.wrap(badTime).putDouble(61,.1);bad(badTime);
        byte[] badScale=data.clone();ByteBuffer.wrap(badScale).putFloat(93,0);bad(badScale);
        byte[] shortData=new byte[data.length-1];System.arraycopy(data,0,shortData,0,shortData.length);bad(shortData);
        byte[] extra=new byte[data.length+1];System.arraycopy(data,0,extra,0,data.length);bad(extra);
    }
}
