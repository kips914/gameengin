import com.astraforge.engine.core.NativeSphereWorld;
import java.io.*;
import java.util.*;
class NativeSphereEventsParity {
 public static void main(String[] args) throws Exception {
  Scanner in=new Scanner(new BufferedInputStream(new FileInputStream(args[0])));in.useLocale(Locale.US);int samples=in.nextInt();
  for(int s=0;s<samples;s++) {
   int n=in.nextInt(),m=in.nextInt(),capacity=in.nextInt(),iterations=in.nextInt();float dt=in.nextFloat();float[] cfg=new float[4];for(int i=0;i<4;i++)cfg[i]=in.nextFloat();
   float[] bodies=new float[n*13];for(int i=0;i<bodies.length;i++)bodies[i]=in.nextFloat();
   int[] types=new int[m];for(int i=0;i<m;i++)types[i]=in.nextInt();
   float[] shapes=new float[m*10];for(int i=0;i<shapes.length;i++)shapes[i]=in.nextFloat();
   float[] materials=new float[m*2];for(int i=0;i<materials.length;i++)materials[i]=in.nextFloat();
   int[] ids=new int[capacity*4],summary=new int[2];float[] geometry=new float[capacity*7];
   int visits=NativeSphereWorld.stepWithContacts(bodies,cfg,iterations,types,shapes,null,null,materials,dt,ids,geometry,summary);
   StringBuilder out=new StringBuilder();out.append(visits).append(' ').append(summary[0]).append(' ').append(summary[1]).append(' ');
   for(float x:bodies)out.append(x).append(' ');
   for(int i=0;i<summary[0];i++){for(int j=0;j<4;j++)out.append(ids[i*4+j]).append(' ');for(int j=0;j<7;j++)out.append(geometry[i*7+j]).append(' ');}
   System.out.println(out.toString());
  }
  in.close();
 }
}
