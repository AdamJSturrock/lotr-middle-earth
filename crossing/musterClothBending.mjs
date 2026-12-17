/* Humanoit src/clothing/cloth-bending.js, revision 0ec53f417dad.
MIT License

Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Local bending resistance. Fit a rotating material frame to each
// overlapping patch. Match curvature in that frame, never to a world
// orientation. Patches can hinge progressively along the entire drop.
export function clothBending(rest,sources,stride){
  const {sqrt}=Math
  const n=sources.length,width=stride*3
  const ref=new Float32Array(n*3),buffer=new Float32Array(ref.length)
  for(let t=0;t<n;t++)for(let k=0;k<3;k++)ref[3*t+k]=.001*rest[sources[t]+k]
  const frames=[]
  // A tangent along each yarn. Orthogonalizing the first against the
  // second leaves a right-handed local frame for the patch.
  let X,Y,Z,xx,xy,xz,yx,yy,yz,zx,zy,zz
  function fit(p,i){
    X=Y=Z=xx=xy=xz=yx=yy=yz=0
    for(let j=i-width;j<=i+width;j+=width)for(let k=j-3;k<=j+3;k+=3){
      const x=p[k],y=p[k+1],z=p[k+2]
      X+=x;Y+=y;Z+=z
      const u=(k-j)/3,v=(j-i)/width
      xx+=u*x;xy+=u*y;xz+=u*z
      yx+=v*x;yy+=v*y;yz+=v*z
    }
    X/=9;Y/=9;Z/=9
    const a=1/sqrt(yx*yx+yy*yy+yz*yz+1e-12)
    yx*=a;yy*=a;yz*=a
    zx=xy*yz-xz*yy;zy=xz*yx-xx*yz;zz=xx*yy-xy*yx
    const b=1/sqrt(zx*zx+zy*zy+zz*zz+1e-12)
    zx*=b;zy*=b;zz*=b
    xx=yy*zz-yz*zy;xy=yz*zx-yx*zz;xz=yx*zy-yy*zx
  }
  const count=new Float32Array(ref.length)
  for(let t=stride;t<n-stride;t++){
    if(t%stride===0||t%stride===stride-1)continue
    const i=t*3
    fit(ref,i)
    frames.push(i)
    for(let j=i-width;j<=i+width;j+=width)for(let k=j-3;k<=j+3;k+=3){
      const x=ref[k]-X,y=ref[k+1]-Y,z=ref[k+2]-Z
      frames.push(x*xx+y*xy+z*xz,x*yx+y*yy+z*yz,x*zx+y*zy+z*zz)
      count[k]++
    }
  }
  const data=Float32Array.from(frames)
  return function project(p,scale,strength){
    buffer.fill(0)
    for(let m=0;m<data.length;){
      const i=data[m++]
      fit(p,i)
      for(let j=i-width;j<=i+width;j+=width)for(let k=j-3;k<=j+3;k+=3){
        const u=data[m++]*scale,v=data[m++]*scale,w=data[m++]*scale
        buffer[k]+=X+u*xx+v*yx+w*zx
        buffer[k+1]+=Y+u*xy+v*yy+w*zy
        buffer[k+2]+=Z+u*xz+v*yz+w*zz
      }
    }
    for(let k=width;k<p.length;k+=3){
      if(count[k])for(let j=k;j<k+3;j++)p[j]+=strength*(buffer[j]/count[k]-p[j])
    }
  }
}
