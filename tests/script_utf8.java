import com.astraforge.engine.core.ProjectScriptLoader;
import java.io.*;
import java.util.*;
class ScriptUtf8Test {
    public static void main(String[] args) throws Exception {
        Scanner scan=new Scanner(new BufferedInputStream(new FileInputStream(args[0])));
        while(scan.hasNext()) {
            String hex=scan.next();byte[] source=new byte[hex.length()/2];
            for(int i=0;i<source.length;i++)source[i]=(byte)Integer.parseInt(hex.substring(i*2,i*2+2),16);
            ByteArrayOutputStream buffer=new ByteArrayOutputStream();DataOutputStream out=new DataOutputStream(buffer);
            out.writeInt(0x41534631);out.writeInt(1);out.writeInt(0);out.writeInt(source.length);out.write(source);out.close();
            try {ProjectScriptLoader.read(new DataInputStream(new ByteArrayInputStream(buffer.toByteArray())),1);System.out.println(1);}
            catch(IOException expected) {System.out.println(0);}
        }
        scan.close();
    }
}
