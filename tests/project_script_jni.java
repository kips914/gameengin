import com.astraforge.engine.core.*;
import java.io.*;
import java.util.Arrays;

class ProjectScriptJniTest {
    static void check(boolean value) {if(!value)throw new AssertionError();}
    static byte[] read(String path) throws Exception {
        DataInputStream input=new DataInputStream(new FileInputStream(path));
        try {byte[] out=new byte[(int)new File(path).length()];input.readFully(out);return out;}finally{input.close();}
    }
    static DataInputStream stream(byte[] bytes) {return new DataInputStream(new ByteArrayInputStream(bytes));}
    static void invalid(byte[] bytes,int count) throws Exception {
        try {ProjectScriptLoader.read(stream(bytes),count);throw new AssertionError("Accepted invalid script asset");}catch(IOException expected){}
    }
    public static void main(String[] args) throws Exception {
        byte[] animation=read(args[0]), data=read(args[1]);
        ProjectAnimation.Node[] nodes=ProjectAnimationLoader.read(stream(animation));
        ProjectScriptLoader.Script[] scripts=ProjectScriptLoader.read(stream(data),nodes.length);
        check(nodes.length==2 && scripts.length==1 && scripts[0].node==0);
        invalid(Arrays.copyOf(data,data.length-1),2);
        byte[] corrupt=data.clone();corrupt[0]=0;invalid(corrupt,2);
        corrupt=data.clone();corrupt[11]=2;invalid(corrupt,2);
        corrupt=data.clone();corrupt[16]=0;invalid(corrupt,2);
        corrupt=data.clone();corrupt[16]=(byte)0xff;invalid(corrupt,2);
        corrupt=Arrays.copyOf(data,data.length+1);invalid(corrupt,2);
        AstraEngine engine=new AstraEngine();Entity[] entities={new Entity(),new Entity()};
        for(Entity entity:entities)engine.scene.addEntity(entity);
        ProjectScriptScene project=new ProjectScriptScene(nodes,scripts,entities);
        project.start(engine);check(project.isStarted());engine.advance(.25);
        float y=(float)(1+Math.sin(.25)*.5);check(Math.abs(entities[0].matrix[13]-y)<1e-5);
        check(Math.abs(entities[1].matrix[13]-y)<1e-5);
        check(Math.abs(entities[1].matrix[0]-(float)(.5*Math.cos(Math.PI/4)))<1e-5);
        check(project.newlyDisabled()==0);project.close(engine);check(!project.isStarted());
        project.start(engine);engine.advance(.25);check(Math.abs(entities[0].matrix[13]-y)<1e-5);project.close(engine);
        // Error disables only the offending script; error report is edge-triggered.
        byte[] bad="function update(){throw Error('bad')}".getBytes("UTF-8");
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();DataOutputStream output=new DataOutputStream(bytes);
        output.writeInt(0x41534631);output.writeInt(1);output.writeInt(0);output.writeInt(bad.length);output.write(bad);output.close();
        ProjectScriptScene broken=new ProjectScriptScene(nodes,ProjectScriptLoader.read(stream(bytes.toByteArray()),2),entities);
        broken.start(engine);engine.advance(.1);check(broken.newlyDisabled()==1);check(broken.lastDisabledMessage().contains("object 1") && broken.lastDisabledMessage().contains("script error"));check(broken.newlyDisabled()==0);broken.close(engine);
        bad="function update(".getBytes("UTF-8");bytes=new ByteArrayOutputStream();output=new DataOutputStream(bytes);
        output.writeInt(0x41534631);output.writeInt(1);output.writeInt(0);output.writeInt(bad.length);output.write(bad);output.close();
        broken=new ProjectScriptScene(nodes,ProjectScriptLoader.read(stream(bytes.toByteArray()),2),entities);
        try {broken.start(engine);throw new AssertionError();}catch(IllegalStateException expected){check(expected.getMessage().contains("object 1") && expected.getMessage().contains("script error"));}
        check(!broken.isStarted());
        NativeSceneRuntime test=new NativeSceneRuntime();test.close(); // failed initialization released its slot
        // Exercise 16 VMs and the full 256 KiB scene-source limit through JNI.
        ProjectAnimation.Node[] maxNodes=new ProjectAnimation.Node[16];Entity[] maxEntities=new Entity[16];
        float[] zero={0,0,0},one={1,1,1};AstraEngine maxEngine=new AstraEngine();
        for(int i=0;i<16;i++) {maxNodes[i]=new ProjectAnimation.Node(-1,zero,zero,one,0,false,new ProjectAnimation.Key[0]);maxEntities[i]=new Entity();maxEngine.scene.addEntity(maxEntities[i]);}
        byte[] simple="function update(dt,self){self.x+=dt;}".getBytes("UTF-8");
        bytes=new ByteArrayOutputStream();output=new DataOutputStream(bytes);output.writeInt(0x41534631);output.writeInt(16);
        for(int i=0;i<16;i++){output.writeInt(i);output.writeInt(simple.length);output.write(simple);}output.close();
        ProjectScriptScene maximum=new ProjectScriptScene(maxNodes,ProjectScriptLoader.read(stream(bytes.toByteArray()),16),maxEntities);
        maximum.start(maxEngine);maxEngine.advance(.25);for(Entity ent:maxEntities)check(Math.abs(ent.matrix[12]-.25)<1e-5);maximum.close(maxEngine);
        byte[] large=new byte[65536];Arrays.fill(large,(byte)' ');System.arraycopy(simple,0,large,0,simple.length);
        bytes=new ByteArrayOutputStream();output=new DataOutputStream(bytes);output.writeInt(0x41534631);output.writeInt(4);
        for(int i=0;i<4;i++){output.writeInt(i);output.writeInt(large.length);output.write(large);}output.close();
        maximum=new ProjectScriptScene(maxNodes,ProjectScriptLoader.read(stream(bytes.toByteArray()),16),maxEntities);
        maximum.start(maxEngine);maxEngine.advance(.25);maximum.close(maxEngine);
        System.out.println("Generated scripted scene asset and host JNI: hierarchy, animation, pause/restart, failures and limits OK");
    }
}
