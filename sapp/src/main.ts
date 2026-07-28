import { loadShaders } from "./loadShaders";
import { canvas, gl, program, cookTorrence, pass, accum, createFramebuffer } from "./utils";

const basevsSource = `#version 300 es
layout (location = 0) in vec2 aPosition;

out vec3 v_uv;

void main() {
  vec4 aPos = vec4( aPosition, 1., 1. );
  v_uv = vec3( aPosition, 1. );
  gl_Position = aPos * 2. - 1.;
}
`;

const passfsSource = `#version 300 es
precision mediump float;
precision mediump sampler2D;

in vec3 v_uv;
uniform sampler2D uTexCoord;
uniform vec2 resolution;

out vec4 fragColor;

void main() {
  vec4 p = texture( uTexCoord, v_uv.xy );
  // vec4 t = bilerp( uTexCoord, v_uv, 1./vec3( resolution, 1.) );
  
  fragColor = vec4( p.xyz, 1. );
}
`

const basefsSource = `#version 300 es
precision mediump float;
precision mediump sampler2D;

in vec3 v_uv;
uniform sampler2D uTexCoord;
// uniform sampler2D uTexMarchCoord;
uniform vec2 resolution;
uniform float frame;
uniform float maxf;

out vec4 fragColor; 

#define PI 3.1415926

const int MAX_MARCHING_STEPS = 1024;
const float EPSILON = 0.0001;


struct SDFResult {
  float d;
  vec3 color;
  float matID;
};



float hash(float seed)
{
    return fract(sin(seed)*43758.5453 );
}

float hash(vec2 p) {
    // From https://www.shadertoy.com/view/4djSRW
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 78.233);
    return fract(p.x * p.y);
}

float rand() {
    // Placeholder for a random number generator function
    return fract(sin(gl_FragCoord.x * 12.9898 + gl_FragCoord.y * 78.233) * 43758.5453);
}

vec2 R2(int n)
{
    const float g = 1.324717957244746;
    const float a1 = 1.0/g;
    const float a2 = 1.0/(g*g);

    return fract(vec2(0.5) + float(n)*vec2(a1,a2));
}

float rand(inout float state)
{
    state = fract(state * 43758.5453123 + 0.61803398875);
    return fract(sin(state) * 43758.5453);
}

float random (vec2 st) {
    return fract(sin(dot(st.xy,
                         vec2(12.9898,78.233)))*
        43758.5453123);
}

float hash11(float p)
{
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}

float hash21(vec2 p)
{
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p)
{
    vec3 p3 = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
    p3 += dot(p3,p3.yzx+33.33);

    return fract((p3.xx+p3.yz)*p3.zy);
}

float sdPlane( vec3 p, vec3 n, float h )
{
  // n must be normalized
  return dot(p,n) + h;
}

float sdBoxFrame( vec3 p, vec3 b, float e )
{
       p = abs(p  )-b;
  vec3 q = abs(p+e)-e;
  return min(min(
      length(max(vec3(p.x,q.y,q.z),0.0))+min(max(p.x,max(q.y,q.z)),0.0),
      length(max(vec3(q.x,p.y,q.z),0.0))+min(max(q.x,max(p.y,q.z)),0.0)),
      length(max(vec3(q.x,q.y,p.z),0.0))+min(max(q.x,max(q.y,p.z)),0.0));
}

float sdCutHollowSphere( vec3 p, float r, float h, float t )
{
  // sampling independent computations (only depend on shape)
  float w = sqrt(r*r-h*h);
  
  // sampling dependant computations
  vec2 q = vec2( length(p.xz), p.y );
  return ((h*q.x<w*q.y) ? length(q-vec2(w,h)) : 
                          abs(length(q)-r) ) - t;
}

float sdBox( vec3 p, vec3 b )
{
  vec3 q = abs(p) - b;
  return length(max(q,0.0)) + min(max(q.x,max(q.y,q.z)),0.0);
}

vec3 menger( in vec3 p )
{
    
    float theta =-0.520;
    mat3 rotY = mat3( cos( theta ), 0., sin(theta), 
                      0., 1., 0.,
                     -sin(theta), 0., cos(theta)
                    );
    float theta2 = 0.352;
    mat3 rotX = mat3( 1., 0., 0., 
                      0., cos(theta2), -sin(theta2),
                     0., sin(theta2), cos(theta2)
                    );
    
    float theta3 = 2.208;
    mat3 rotZ = mat3( cos(theta3), -sin(theta3), 0.,
                      sin(theta3), cos(theta3), 0.,
                     0., 0., 1.
                    );
    
    // p = p * rotZ;

   float d = sdBox(p ,vec3(1.0));

   float s = 1.0;
   for( int m=0; m<3; m++ )
   {
      vec3 a = mod( p*s , 2.0 )-1.0;
      s *= 3.0;
      vec3 r = abs(1.0 - 3.0*abs(a));

      float da = max(r.x,r.y);
      float db = max(r.y,r.z);
      float dc = max(r.z,r.x);
      float c = (min(da,min(db,dc))-1.0)/s;

      d = max(d,c);
   }
	float box = sdBox((p - vec3(1.2)) * rotZ * rotX * rotY ,vec3(2.0));
   return vec3(max(-box,d),1.0,1.0);
}

vec3 rotZ( vec3 v, float angle ) {
        float theta3 = angle;
    mat3 rotZ = mat3( cos(theta3), -sin(theta3), 0.,
                      sin(theta3), cos(theta3), 0.,
                     0., 0., 1.
                    );
    
    return v * rotZ;
}

vec3 rotY( vec3 v, float angle ) {
    float theta =angle;
    mat3 rotY = mat3( cos( theta ), 0., sin(theta), 
                      0., 1., 0.,
                     -sin(theta), 0., cos(theta)
                    );
    
    return v * rotY;
}

vec3 rotX( vec3 v, float angle ) {
    float theta =angle;
    mat3 rotX = mat3( 1., 0., 0., 
                      0., cos(theta), -sin(theta),
                     0., sin(theta), cos(theta)
                    );
    
    return v * rotX;
}

float mandelbulb( vec3 p )
{
    vec3 w = p;
    float m = dot(w,w);

    vec4 trap = vec4(abs(w),m);
	float dz = 1.0;
    
	for( int i=0; i<4; i++ )
    {

        // dz = 8*z^7*dz
		dz = 8.0*pow(m,3.5)*dz + 1.0;
      
        // z = z^8+c
        float r = length(w);
        float b = 8.0*acos( w.y/r);
        float a = 8.0*atan( w.x, w.z );
        w = p + pow(r,8.0) * vec3( sin(b)*sin(a), cos(b), sin(b)*cos(a) );      
        
        trap = min( trap, vec4(abs(w),m) );

        m = dot(w,w);
		if( m > 256.0 )
            break;
    }

    // distance estimation (through the Hubbard-Douady potential)
    return 0.25*log(m)*sqrt(m)/dz;
}
   
vec4 qsqr( vec4 a ) // square a quaterion
{
    return vec4( a.x*a.x - a.y*a.y - a.z*a.z - a.w*a.w,
                 2.0*a.x*a.y,
                 2.0*a.x*a.z,
                 2.0*a.x*a.w );
}
vec4 qmul( in vec4 a, in vec4 b)
{
    return vec4(
        a.x * b.x - a.y * b.y - a.z * b.z - a.w * b.w,
        a.y * b.x + a.x * b.y + a.z * b.w - a.w * b.z, 
        a.z * b.x + a.x * b.z + a.w * b.y - a.y * b.w,
        a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y );

}
vec4 qconj( in vec4 a )
{
    return vec4( a.x, -a.yzw );
}
float qlength2( in vec4 q )
{
    return dot(q,q);
}

float mandelbrot( vec3 p ) {
    
    
    float theta =0.00;
    mat3 rotY = mat3( cos( theta ), 0., sin(theta), 
                      0., 1., 0.,
                     -sin(theta), 0., cos(theta)
                    );
    float theta2 = -0.3;
    mat3 rotX = mat3( 1., 0., 0., 
                      0., cos(theta2), -sin(theta2),
                     0., sin(theta2), cos(theta2)
                    );
    
    float theta3 = -.0;
    mat3 rotZ = mat3( cos(theta3), -sin(theta3), 0.,
                      sin(theta3), cos(theta3), 0.,
                     0., 0., 1.
                    );
    // p *= rotX;
    // p *= rotY;
    
    vec4 c = vec4( p * rotX * rotZ, 0. ) ;

    // c.yz = -c.zy;
    vec4 dz = vec4(0.0); 
     
    vec4 z_n = vec4( 0., 0., 0., 0. );
    float r2 = 0.;
    for( int i = 0; i < 100; i ++ ) {
        
        // z_n.yx = -z_n.xy;
        z_n.zy = -z_n.yz;
        
        
        if (r2 > 128.) {
            break;
        }
        
        dz = 2. * qmul( z_n, dz ) + vec4( 1., 1., 1., 1. );
        dz.zy = -dz.yz;
		// dz = 2. * length( abs(z_n) ) * (dz) + 1.;
        
		z_n = qsqr(z_n) + c;
        
            // float x_new = z_n.x * z_n.x - z_n.y * z_n.y - z_n.z * z_n.z;
        // float y_new = (2.0 * z_n.x * z_n.y) ;
        // float z_new = 2.0 * (z_n.x * z_n.z) ;

        // z_n = vec4(x_new, y_new, z_new, 0.) + c;
        // z_n = qsqr( abs( z_n ) ) + c;

        // z_n = abs(z_n);

//         float x_new = z_n.x * z_n.x - z_n.y * z_n.y - z_n.z * z_n.z + c.x;
//         float y_new = abs(2.0 * z_n.x * z_n.y) + c.y;
//         float z_new = 2.0 * abs(z_n.x * z_n.z) + c.z;

//         z_n = vec3(x_new, y_new, z_new);
            
        r2 = dot( z_n, z_n );
    }
//         dz = 2. * r2  * dz + 1.;
//         r2 = dot( z_n, z_n );

// 		z_n = qsqr(z_n) + c;	        
     // return   sqrt(dot( z_n, z_n )/dot( dz, dz ))*log(sqrt(dot( z_n, z_n )));
    return .25*sqrt(r2/dot(dz,dz))*log(r2);
    
    // iterat
    
 }

 float opSmoothUnion( float a, float b, float k )
{
    k *= 4.0;
    float h = max(k-abs(a-b),0.0);
    return min(a, b) - h*h*0.25/k;
}

float opSubtraction( float a, float b )
{
    return max(-a,b);
}

float opSmoothIntersection( float a, float b, float k )
{
    return -opSmoothUnion(-a,-b,k);

    // k *= 4.0;
    // float h = max(k-abs(a-b),0.0);
    // return max(a, b) + h*h*0.25/k;
}

mat2 rotate (float angle) {
  float s = sin (angle);
  float c = cos (angle);

  return mat2 (c, -s, s, c);
}

float sierpinski3 (vec3 z) {
    float iterations = 7.0;
    float Scale = 3.0;
    vec3 Offset = 2. * vec3( 1. );
    float i = 0.0;

    float d = sdBox( z, vec3(2.) );

    float bailout = 3000.0;

    float r = length (z);
    int n = 0;

    // z = rotY( z, PI / 3. );

    while (n < int (iterations)) {

        // z.yx *= rotate(PI/3.0);

        float e = sdBox( z, Offset ) * pow (Scale, -float (n));
        // float e = (length(z) - 2.) * pow (Scale, -float (n));

        // d = opSmoothSubtraction( d, e, .04 / Scale );
        // // d = opSmoothUnion( e, d, .03 * pow (Scale, -float (n)));
        d = max( e, d );

        z.x = abs (z.x);
        z.y = abs (z.y);
        z.z = abs (z.z);

        if (z.x - z.y < 0.0) z.xy = z.yx; // fold 1
        if (z.x - z.z < 0.0) z.xz = z.zx; // fold 2
        if (z.y - z.z < 0.0) z.zy = z.yz; // fold 3

        // z.yz *= rotate(PI/3.0);
        // z.xz *= rotate(PI/3.0);

        z.x = z.x * Scale - Offset.x * (Scale - 1.0);
        z.y = z.y * Scale - Offset.y * (Scale - 1.0);
        z.z = z.z * Scale;

        if (z.z > 0.5 * Offset.z * (Scale - 1.0)) {
        z.z -= Offset.z * (Scale - 1.0);
        }

        r = length (z);
        z = rotZ( z, PI / 3. );
        z = rotY( z, PI / 3. );
        // z = rotX( z, PI / 3. );

        n++;
    }


    return d;
}

struct Light {
    float radius;
    // float pdf_area;
    vec3 pos;
    vec3 Le;
};

const int n_lights = 3;

Light lights[n_lights] = Light[n_lights](
    // key 
    Light( .5, vec3( -3., 4.5, 3.5 ), vec3( 1. ) * 20. ),
    // fill
    Light( .5, vec3( 3., 2., 3.5 ), vec3( .8, 1., 1. ) * 5. ),
    // rim
    Light( .5, vec3( 0., 4.5, -1.5 ), vec3( 1. ) * 15. )
);

// float radius = .2;
// vec3 lightPos = (vec3(0., 2.5, 1.3) );
// vec3 Le = vec3( 1. ) * 75.;

SDFResult sceneSDF( vec3 p ) {
    // float theta =.3;
    // mat3 rotY = mat3( cos( theta ), 0., sin(theta), 
    //                   0., 1., 0.,
    //                  -sin(theta), 0., cos(theta)
    //                 );
    
                    
    // return SDFResult(length( p ) - .7, vec3(1., 0., 0.), 1.);
    // === Objects inside the room ===
    // SDFResult obj1 = SDFResult(length(p - vec3(-1., -.2, 4.)) - 0.7, vec3(0.0), 2.); // red sphere
    // SDFResult obj1 = SDFResult(length(p - vec3(0.1, .9, 6.)) - 0.7, vec3(0.0), 2.); // red sphere
    // SDFResult obj2 = SDFResult(sdBox(rotY(p, 0.3) + vec3(-1.5, -.2, -1.), vec3(0.7, 1.2, .7)), vec3(1., 1., 1.), 1.); // green box
    // SDFResult obj3 = SDFResult(length(p + vec3(0.2, -0., 0.)) - 0.7, vec3(0.), 3.); // red sphere
    // SDFResult obj3 = SDFResult(length(p + vec3(-1.7, -2.2, -.3)) - 0.6, vec3(0.), 3.); // red sphere
    // SDFResult obj4 = SDFResult(sdBox( p + vec3(0., -2.9, -2.), vec3( .75, 0.01, .75 ) ),  vec3(1., .8, .6) , 4.); 
    // SDFResult obj4 = SDFResult(length( p + vec3(1.1, -3., -13.) )-1.,  vec3(1., .8, .6) , 4.); 
    
    SDFResult obj5 = SDFResult(mandelbulb( .6*rotY(p, 0.3) + vec3(-0.4, -.6, -1.) ) ,  vec3(1., 0.8, 0.8), 1.); 
    // SDFResult obj5 = SDFResult(menger( .6*rotY(p, 0.3) + vec3(-0.4, -.45, -1.) ).x ,  vec3(1.), 1.); 
    // SDFResult obj5 = SDFResult(sierpinski3( 2. * (p + vec3( 0., -1., 0. )) ) / 2. ,  vec3(1.0, 0.65, 0.5), 1.); 

    // SDFResult obj6 = SDFResult(mandelbrot( rotY(.7*p, -0.) + vec3(-0.3, -1., -1.) ) ,  vec3(1.), 1.); 
    
    SDFResult obj1 = SDFResult(
        sdBox(
            rotY(p + vec3(0.9, -0.2, -0.6), 0.30),
            vec3(0.45, 0.9, 0.45)
        ),
        vec3(1.0),
        1.
    );

    SDFResult obj2 = SDFResult(
        sdBox(
            rotY(p + vec3(-0.8, -0.55, 0.7), -0.28),
            vec3(.45)
        ),
        vec3(1.0),
        1.
    );
    
    // SDFResult light = SDFResult(
    //     length(p - lightPos) - (radius-EPSILON),
    //     Le,
    //     4.
    // );
    
    // === Walls and floor ===
    SDFResult floor = SDFResult(
        sdBox(p + vec3(0.,1.,0.), vec3(5.,0.05,5.)),
        vec3(1.0),
        1.
    );

    // ceiling (y = 3)
    SDFResult ceil = SDFResult(
        sdBox(p + vec3(0.,-5.3,0.), vec3(5.,0.05,5.)),
        vec3(1.0),
        1.
    );
        
    SDFResult backWall = SDFResult(
        sdBox(p + vec3(0.,0.,5.), vec3(5.,5.3,0.05)),
        vec3(1.0),
        1.
    );

    SDFResult frontWall = SDFResult(
        sdBox(p + vec3(0.,0.,-5.), vec3(5.,5.3,0.05)),
        vec3(0.7, 1., .4),
        1.
    );

    // left wall
    SDFResult leftWall = SDFResult(
        sdBox(p + vec3(5.,0.,0.), vec3(0.05,5.3,5.)),
        vec3(1.0, 0., 0.),
        1.
    );

    // right wall
    SDFResult rightWall = SDFResult(
        sdBox(p + vec3(-5.,0.,0.), vec3(0.05,5.3,5.)),
        vec3(0., 0., 1.),
        1.
    );

    SDFResult res = obj5;
    // if (obj7.d < res.d) res = obj7;
    // if (light.d < res.d) res = light;

    for( int i = 0; i < n_lights; i ++ ) {
    
        Light l = lights[ i ];

        SDFResult light = SDFResult(
            length(p - l.pos) - (l.radius-EPSILON),
            l.Le,
            4. + float(i)
        );

        if (light.d < res.d) res = light;
    }

    // if (obj4.d < res.d) res = obj4;
    
    if (floor.d < res.d) res = floor;
    if (ceil.d < res.d) res = ceil;
    if (backWall.d < res.d) res = backWall;
    // if (frontWall.d < res.d) res = frontWall;
    if (leftWall.d < res.d) res = leftWall;
    if (rightWall.d < res.d) res = rightWall;

    return res;
}

SDFResult march( float start, float end, vec3 eye, vec3 viewRayDirection ) {
  float depth = start;
  for (int i = 0; i < MAX_MARCHING_STEPS; i++) {
      SDFResult dist = sceneSDF(eye + depth * viewRayDirection);
      if (dist.d < EPSILON) {
          // We're inside the scene surface!
          return SDFResult( depth, dist.color, dist.matID );
      }
      // Move along the view ray
      depth += dist.d;

      if (depth >= end) {
          // Gone too far; give up
          return SDFResult( -1., dist.color, dist.matID );
      }
  }
  return SDFResult( -1., vec3( 0. ), 1. );
}

vec3 rayDirection(float fieldOfView, vec2 size, vec2 fragCoord) {
    vec2 xy = fragCoord - size / 2.0;
    float z = size.y / tan(radians(fieldOfView) / 2.0);
    return normalize(vec3(xy, -z));
}

mat4 viewMatrix(vec3 eye, vec3 center, vec3 up) {
    // Based on gluLookAt man page
    vec3 f = normalize(center - eye);
    vec3 s = normalize(cross(f, up));
    vec3 u = cross(s, f);
    return mat4(
        vec4(s, 0.0),
        vec4(u, 0.0),
        vec4(-f, 0.0),
        vec4(0.0, 0.0, 0.0, 1)
    );
}

vec3 estimateNormal(vec3 p) {
    return normalize(vec3(
        sceneSDF(vec3(p.x + EPSILON, p.y, p.z)).d - sceneSDF(vec3(p.x - EPSILON, p.y, p.z)).d,
        sceneSDF(vec3(p.x, p.y + EPSILON, p.z)).d - sceneSDF(vec3(p.x, p.y - EPSILON, p.z)).d,
        sceneSDF(vec3(p.x, p.y, p.z  + EPSILON)).d - sceneSDF(vec3(p.x, p.y, p.z - EPSILON)).d
    ));
}

float GeometrySchlickGGX(float NdotX, float roughness) {
    float r = roughness + 1.0;
    float k = (r * r) / 8.0;
    return NdotX / (NdotX * (1.0 - k) + k);
}

float GeometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
    float NdotV = max(dot(N, V), 0.0);
    float NdotL = max(dot(N, L), 0.0);
    float ggx1 = GeometrySchlickGGX(NdotV, roughness);
    float ggx2 = GeometrySchlickGGX(NdotL, roughness);
    return ggx1 * ggx2;
}

vec3 CookTorrance(vec3 materialDiffuseColor,
	vec3 materialSpecularColor,
	vec3 normal,
	vec3 lightDir,
	vec3 viewDir,
	vec3 lightColor,
    float F0, float roughness)
{
	float NdotL = max(0., dot(normal, lightDir));
	float Rs = 0.0;
	if (NdotL > 0.) 
	{
		vec3 H = normalize(lightDir + viewDir);
		float NdotH = max(0., dot(normal, H));
		float NdotV = max(0., dot(normal, viewDir));
		float VdotH = max(0., dot(lightDir, H));

		// Fresnel reflectance
		float F = pow(1.0 - VdotH, 5.0);
		F *= (1.0 - F0);
		F += F0;

		// Microfacet distribution by Beckmann
		float m_squared = roughness * roughness;
		float r1 = 1.0 / (4.0 * m_squared * pow(NdotH, 4.0));
		float r2 = (NdotH * NdotH - 1.0) / (m_squared * NdotH * NdotH);
		float D = r1 * exp(r2);


		float G = GeometrySmith(normal, viewDir, lightDir, roughness);

		Rs = (F * D * G) / (PI * NdotL * NdotV);
	}
	return materialDiffuseColor * lightColor * NdotL + lightColor * materialSpecularColor * Rs;
}

vec3 RandomUnitVectorInHemisphereOf(vec3 normal, vec2 r) {
    float r1 = r.x;
    float r2 = r.y;
    
    // Convert to polar coordinates
    float phi = 2.0 * PI * r1;
    float cosTheta = sqrt(1.0 - r2);
    float sinTheta = sqrt(r2);
    
    // Calculate the direction in local space
    vec3 localDir = vec3(cos(phi) * sinTheta, sin(phi) * sinTheta, cosTheta);
    
    // Create a transformation matrix from the normal
    vec3 up = abs(normal.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    vec3 tangentX = normalize(cross(up, normal));
    vec3 tangentY = cross(normal, tangentX);
    
    // Transform the local direction to world space
    vec3 worldDir = localDir.x * tangentX + localDir.y * tangentY + localDir.z * normal;
    
    return normalize(worldDir);
}


vec3 cosineDirection( in float seed, in vec3 nor)
{
    // compute basis from normal
    // see http://orbit.dtu.dk/fedora/objects/orbit:113874/datastreams/file_75b66578-222e-4c7d-abdf-f7e255100209/content
    vec3 tc = vec3( 1.0+nor.z-nor.xy*nor.xy, -nor.x*nor.y)/(1.0+nor.z);
    vec3 uu = vec3( tc.x, tc.z, -nor.x );
    vec3 vv = vec3( tc.z, tc.y, -nor.y );
    
    float u = random( gl_FragCoord.xy/resolution.xy + hash(seed)  );
    float v = random( gl_FragCoord.xy/resolution.xy + hash(seed)  );
    float a = 6.283185 * v;

    return sqrt(u)*(cos(a)*uu + sin(a)*vv) + sqrt(1.0-u)*nor;
}

float shadow( in vec3 ro, in vec3 rd)
{
    const float tmax = 128.0;
    float t = 0.01;
    for(int i=0; i<80; i++ )
    {
        float h = sceneSDF(ro+rd*t).d;
        if( h<0.0001 || t>tmax ) break;
        t += h;
    }
    return clamp( t, 0., 1. );
}

float PowerHeuristic( float nf, float fPdf, float ng, float gPdf ) {
    float f = nf * fPdf;
    float g = ng * gPdf;
    return ( f * f ) / ( f * f + g * g );
}

vec3 rendererCalculateColor( vec3 ro, vec3 rd,float sa, float frame, vec3 eye )
{
    vec3 col = vec3(0.0);          
    vec3 throughput = vec3(1.);
    const int maxBounces = 7;  
    
    for (int i = 0; i < maxBounces; i++) {
        rd = normalize(rd);
        SDFResult hit = march(EPSILON, 128.000, ro, rd);

        float seed = sa + float(i) * 17.0 + frame * 1000.0;
        
        float r = clamp(hash21( gl_FragCoord.xy + vec2(seed * 52.4, seed *  85.5 )), 0.0, 0.999999);
        int lightInd = int(r * float(n_lights));

        // int lightInd = int( float(n_lights) *  );
        Light light = lights[ lightInd ];

        if (hit.d < 0.) {
            // if( i==0 ) return mix( 0.1*vec3(0.8,0.9,1.0), vec3(0.6, 0.8, 0.9), smoothstep(0.05,0.1,rd.y) );
            col+=vec3(0.);
            break;
            
        }
        
        // if (hit.d >= 128.0) {
        //     vec3 skyCol =vec3(10.); // or vec3(0.7, 0.9, 1.0) for a simple gradient
        //     if (i == 0) {
        //         return skyCol;
        //     } else {
        //         // col += throughput * skyCol;
        //         return vec3(0., 1., 0.);
        //     }
        // }

        if (hit.matID == 4.) {
            if (i == 0) {
                for( int n = 0; n < n_lights; n ++ ) {
                    col += throughput * lights[n].Le;
                }
            }
            
            break;
        }

        vec3 pos = ro + rd * (hit.d);
        vec3 nor = estimateNormal(pos);
            
        bool frontFace = dot( rd, nor ) > 0.;
    
        if( frontFace ) nor=-nor;
            
        // if(length(nor) < 1e-5) return vec3(0., 1., 0.);

        vec2 z = hash22(gl_FragCoord.xy + vec2(seed * 78.4, seed *  25.5 ));
        // float z1 = rand(sa);
        // float z2 = rand(sa)
        
        float rndTheta = z.x * 2. * float(PI);
        float rndZ = z.y * 2. - 1.;
        float rndX = sqrt( 1. - rndZ * rndZ ) * cos( rndTheta );
        float rndY = sqrt( 1. - rndZ * rndZ ) * sin( rndTheta );
        
        vec3 rndPoint = light.pos + light.radius * vec3( rndX, rndY, rndZ );
        vec3 normal = normalize( rndPoint - light.pos );

        vec3 lDir = rndPoint - pos;
        vec3 liray = normalize( lDir );
        float dist2 = dot( lDir, lDir );

        vec3 albedo = hit.color / PI;

        SDFResult shadow = march( EPSILON, sqrt(dist2)-EPSILON, pos + nor * EPSILON, liray );
        bool occluded =shadow.d > 0.0 &&
shadow.d < sqrt(dist2) - EPSILON;

        // if( occluded ) continue;
            
        float cosThetaL = max(dot(normal, -liray), 0.);
        if( cosThetaL <= 0.0 ) continue;

        float cosTheta = max(dot(nor, liray), 0.);
        if (cosTheta <= 0.) continue;

        float pdf_area = 1. / (4. * PI * light.radius * light.radius);
        float pdf_omega = (1.0 / float(n_lights)) * pdf_area * dist2 / cosThetaL;
        vec3 Li =(1. - float(occluded)) * light.Le * cosThetaL / pdf_omega;

        float pdf = cosTheta / PI; 

        // col += Li * throughput * albedo * cosTheta;
        col += PowerHeuristic( 1., pdf_omega, 1., pdf ) * throughput * albedo * cosTheta * Li;

        vec3 bounceDir = RandomUnitVectorInHemisphereOf( nor, 
                                                         hash22( 
                                                            gl_FragCoord.xy + vec2(seed * 56.6, seed * 89.3) 
                                                         ) 
                                                       );
        SDFResult aHit = march( EPSILON, 128., pos + nor * EPSILON, bounceDir );
        bool aShadow = aHit.matID >= 4.;

        // if( cosTheta <= 0. ) continue;

        if( aShadow ) {
            Light light = lights[ int(aHit.matID - 4.) ];
            vec3 lightPoint = pos + bounceDir * aHit.d;

            vec3 lightNormal = normalize(lightPoint - light.pos);
            float lightDist2 = dot(lightPoint - pos, lightPoint - pos);

            pdf_area = 1. / (4. * PI * light.radius * light.radius);
            cosTheta = max(dot(nor, bounceDir), 0.0);
            
            if( cosTheta <= 0. ) continue;
            pdf = cosTheta / (PI);

            cosThetaL = max(dot(lightNormal, -bounceDir),0.0);
            if( cosThetaL <= 0. ) continue;
            
            pdf_omega = (1.0 / float(n_lights)) * pdf_area * lightDist2 / cosThetaL; 

            col += PowerHeuristic( 1., pdf, 1., pdf_omega ) * throughput * albedo * light.Le / pdf;
        }
        // col *= throughput;

        throughput *= albedo * cosTheta / pdf;

        if (i > 3) {
            float p = clamp(
                max(throughput.r, max(throughput.g, throughput.b)),
                0.05,
                0.95
            ); 

            if (hash21(gl_FragCoord.xy + vec2(seed * 56.6, seed * 89.3) ) > p)
                break;

            throughput /= p;
        }

        rd = bounceDir; 
        ro = pos + nor * EPSILON;

        // else 
//         else if( hit.matID==2. ) {
//             float ior = 1.5;
//             float F0 = pow((1.0 - ior) / (1.0 + ior), 2.0);

//             float n1 = 1.;
//             float n2 = 1.5;

//             float cos_theta =dot(-rd, nor);

//             if (cos_theta < 0.) {
//                 // Swap the indices of refraction for exiting the medium
//                 // vec3 nor_ = -nor;
//                 nor = -nor;
//                 cos_theta =dot(-rd, nor);
//                 // float temp = n1;
//                 n1 = n2;
//                 // n2 = temp;
//                 // break;

//             }

//             float eta = n1 / n2;
//             float k = 1.0 - eta * eta * (1.0 - cos_theta * cos_theta);

//             float reflect_prob, R0;
//             vec3 reflect_dir, refract_dir;


//             if (k < 0.0) {
//                 reflect_prob = 1.0;
//                 // refract_dir = vec3(.0);
//                 reflect_dir = normalize(reflect(rd, nor));

//             } else {
//                 refract_dir = refract( rd, nor, eta );
//                 R0 = ((n1 - n2) / (n1 + n2)) * ((n1 - n2) / (n1 + n2));
//                 reflect_prob = R0 + (1.0 - R0) * pow(1.0 - cos_theta, 5.0);
//                 reflect_dir = normalize(reflect(rd, nor));
//             }

//             vec3 direct = CookTorrance(
//                 hit.color, vec3(1.0),
//                 nor, lightDir,
//                 -rd,
//                 lightCol,
//                 0.04, 0.06
//             );
            
//             float NdotL = max(dot(nor, lightDir), 0.0);
//             col += throughput * direct * NdotL; 
            
//             if (hash(sa) <reflect_prob) {
//                 rd = reflect_dir ;
//                 ro = pos + nor * EPSILON ;
//                 throughput *= vec3(0.9, 0.95, 1.0);
//             } else {
//                 rd = refract_dir;
//                 ro =  pos +  refract_dir ;
//                 throughput *= vec3(0.9, 0.95, 1.0);
//             }
            
//         } else if( hit.matID==3. ) {
//             // if (dot(rd, nor) > 0.0) nor = -nor;
//             vec3 direct = CookTorrance(
//                 hit.color, vec3(1.0),
//                 nor, lightDir,
//                 -rd,
//                 lightCol,
//                 0.8, 0.06
//             );
//             float NdotL = max(dot(nor, lightDir), 0.0);
//             col += throughput * direct * NdotL;
            
//             vec3 reflect_dir = reflect(rd, nor);
            
//             rd = reflect_dir;
//             ro = pos+nor * EPSILON ;

            
//         } else if(hit.matID==4.) {
//             throughput *= vec3(1.0, 0.75, 0.55) * 15.0;
//             col += throughput;
//                 // col = col / (col + vec3(1.0));
//     // col = pow(col, vec3(1.0 / 2.2));
//             break;
//         } else if(hit.matID <= 0.) {
//                         vec3 skyCol =vec3(10.); // or vec3(0.7, 0.9, 1.0) for a simple gradient
//             if (i == 0) {
//                 return skyCol;
//             } else {
//                 col += throughput * skyCol;
//                 break;
//             }
//         }
        

    }
    // col = col / (col + vec3(1.0));
    // col = pow(col, vec3(1.0 / 2.2));
    return col;
}

struct Lens {
    vec3 point;
    vec3 dir;
};

Lens thinLensRay( float apertureSize, vec2 st, vec3 eye, vec3 center, float frame, float seed ) {
    
    // vec2 st = gl_FragCoord.xy / u_resolution.xy;
    // st -= .5;
    // st *= vec2( 1. );
    
    vec3 n = normalize(eye-center);
    vec3 sensor = center + n * 1.5;
	vec3 focalPlane =  center + n * 3.9;
    
    vec3 worldUp = vec3( 0., -1., 0. );
    vec3 right = normalize(cross(center - eye, worldUp ));
    vec3 up = normalize(cross(center - eye, right));
    
    // float r1 = rand( seed );
    // float theta = rand( seed );
    
    vec2 z = hash22(gl_FragCoord.xy + vec2(seed * 28.4, seed *  29.5 ));

    float r = z.x*apertureSize;
    float a = z.y * (2. * PI);
    vec2 rndPointOnAperture = vec2(r * cos(a), r * sin(a));
    
    vec3 rndAperturePointWrld = center + rndPointOnAperture.x * right + rndPointOnAperture.y * up;
    
    vec3 pixelWrld = sensor + st.x * right + st.y * up;
    
    vec3 primaryRay = normalize( pixelWrld-center );
    
    vec3 F_c = focalPlane - center;
    float dirDotNor = dot(primaryRay, n);
    float focalPlaneParam = dot(F_c, n) / dirDotNor;
    vec3 focalPlanePoint = center + primaryRay * focalPlaneParam;
    
    vec3 rayDir = normalize( focalPlanePoint - rndAperturePointWrld );
    return Lens(rndAperturePointWrld, rayDir);
}

void main() {
    vec2 st = gl_FragCoord.xy / resolution.xy;
    st -= .5;
    vec3 eye = vec3(0., 1.5, 0.0);
    // vec3 center = vec3(-1.6, -.8, 1.);
	vec3 center = vec3(0.0,3.,5.50);

    vec3 viewDir = rayDirection(5., resolution / 6., gl_FragCoord.xy);
    // vec3 eye = vec3(2.2, 2.1, 20.);

    mat4 view = viewMatrix(eye, vec3(-1.6, -.8, 4.), vec3(0., 0.1, 0.));
    
    // vec3 worldDir = (view * vec4(viewDir, 0.0)).xyz;

    
    vec3 c = vec3(0.);
    const float steps = 1.;
    // for( int i = 0; i < int( steps ); i ++ ) {
        
    //     float sa = random( st + hash( float(i) ) );
    //     c += rendererCalculateColor( center, worldDir, sa, float(i), eye );
    // }
    
    vec4 previousColor = texture(uTexCoord, gl_FragCoord.xy / resolution);
    vec3 accumulatedColor = previousColor.xyz;
    
    vec2 seed = gl_FragCoord.xy + vec2(frame * 37.6, frame * 94.5);
    float sa = hash11((frame * .33 + .5)/steps);
    // float sa =  random( st + hash(frame)  );
    
    Lens worldDir = thinLensRay( .0, st, eye, center, frame, sa);
    vec3 currentColor = rendererCalculateColor( worldDir.point, worldDir.dir, sa, float(frame), eye );;

    vec3 blendedColor = (accumulatedColor * float(frame - 1.) + currentColor) / float(frame);

  fragColor =  vec4(blendedColor, 1.0);;
    
  // fragColor = vec4( c/steps, 1. );
}
`

loadShaders( gl, program, basefsSource, basevsSource )
loadShaders( gl, pass, passfsSource, basevsSource )

const positionLoc = gl.getAttribLocation(program, 'aPosition');
const frameLoc = gl.getUniformLocation(program, 'frame');
const maxfLoc = gl.getUniformLocation(program, 'maxf');
const resLoc = gl.getUniformLocation(program, 'resolution');
const texLoc = gl.getUniformLocation(program, 'uTexCoord');

// const mouseLoc = gl.getUniformLocation(program, 'mouse');
// const baseLoc = gl.getUniformLocation(program, 'base');
// const colorLoc = gl.getUniformLocation(program, 'u_color');

const pass_texLoc = gl.getUniformLocation(pass, 'uTexCoord');
const pass_resLoc = gl.getUniformLocation(pass, 'resolution');
const pass_positionLoc = gl.getAttribLocation(pass, 'aPosition');

const w = 600 
const h = 600
let maxf = 1024 
let n_tiles = 10 * 10 // sqrt must be an integer

canvas.width = w;
canvas.height = h;


let tiles = (new Array( n_tiles ).fill( 0 )
).fill(0)
.map((_, i) => i)
// .filter(i => i >= 35837 && i < 35838)
.map(i => {

  const width = 1;
  const height = 1;

  let n2 = Math.sqrt(n_tiles);
  
  let coeff = 1/n2
  let xoff = (width/n2 * (i % n2))
  let yoff = (height/n2 * Math.floor( i / n2 ) )

  return [

    0. + xoff, 0. + yoff,
    coeff    + xoff, 0. + yoff,
    0. + xoff, coeff    + yoff,
    
    0. + xoff, coeff    + yoff,
    coeff    + xoff, 0. + yoff,
    coeff    + xoff, coeff    + yoff,
  ]
} )

const positionBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
gl.enableVertexAttribArray(positionLoc);
gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);

gl.getExtension('EXT_color_buffer_float');

let framebuffer1 = createFramebuffer(1, gl, w, h, [0, 0, 0, 1 ]);
let framebuffer2 = createFramebuffer(2, gl, w, h/1., [0, 0, 0, 1]);
let framebuffer3 = createFramebuffer(3, gl, w, h, [0, 0, 0, 0 ]);

const tileBuffer = gl.createBuffer();
const fullBuffer = gl.createBuffer();

gl.bindBuffer( gl.ARRAY_BUFFER, fullBuffer );
const coeff = 1.;
const xoff = 0
const yoff = 0
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    // Front face
    1.-coeff + xoff, 1.-coeff + yoff,
    coeff + xoff, 1.-coeff + yoff,
    1.-coeff + xoff,  coeff + yoff,
    1.-coeff + xoff,  coeff + yoff,
    coeff + xoff, 1.-coeff + yoff,
    coeff + xoff,  coeff + yoff,

]), gl.STATIC_DRAW);


(tiles as typeof tiles | (() => any)[])[(Symbol as any).asyncIterator] = async function*() {
  
  for( let [ idx, tile ] of tiles.entries() ) {

    let time = Date.now()

    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
    gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(positionLoc);
    // const positionBuffer = gl.createBuffer();
    // gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tile), gl.STATIC_DRAW);
    
    // gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    
  
    await new Promise( resolve => {
      const compute = ( i: number, maxf: number ) => {

        if( i >= maxf ) {

            const elapsed = Date.now() - time;

            const minutes = Math.floor(elapsed / 60000);
            const seconds = Math.floor((elapsed % 60000) / 1000);

            const text = `${minutes}m ${seconds}s`;
            console.log( "done with tile: " + idx + " in: " + text )

            gl.bindBuffer( gl.ARRAY_BUFFER, fullBuffer )
            gl.vertexAttribPointer(pass_positionLoc, 2, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(pass_positionLoc);
        //   const coeff = 1.;
        //   const xoff = 0
        //   const yoff = 0

        //   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        //       // Front face
        //       1.-coeff + xoff, 1.-coeff + yoff,
        //       coeff + xoff, 1.-coeff + yoff,
        //       1.-coeff + xoff,  coeff + yoff,
        //       1.-coeff + xoff,  coeff + yoff,
        //       coeff + xoff, 1.-coeff + yoff,
        //       coeff + xoff,  coeff + yoff,

        //   ]), gl.STATIC_DRAW);

          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          
          // Bind framebuffer3 for rendering
          gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer3.fbo);
          gl.viewport(0, 0, w, h);
          
          // Use the pass shader program
          gl.useProgram(pass);
          
          // Bind the texture from framebuffer2
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, framebuffer2.texture);
          gl.uniform1i(pass_texLoc, 0);
          
          // Draw the triangles, adding the new data to the existing framebuffer3 data
          gl.drawArrays(gl.TRIANGLES, 0, tile.length / 2);
          
          // Unbind the framebuffer
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          
          // Disable blending if you don't need it afterward
          gl.disable(gl.BLEND);

        //   gl.deleteTexture( framebuffer1.texture )
        //   gl.deleteTexture( framebuffer2.texture )
        //   gl.deleteFramebuffer( framebuffer1.fbo )
        //   gl.deleteFramebuffer( framebuffer2.fbo )

        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer1.fbo);
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer2.fbo);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null)

        let err = gl.getError();
        if (err !== gl.NO_ERROR) {
            console.log("GL error:", err.toString(16));
        }

          resolve( 0 )
          return 
        
        }
      
        // for( let i = 1; i < maxf; i ++ ) {
          
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer2.fbo);
        gl.viewport(0, 0, w, h);
        
        gl.useProgram( program )
        
        // gl.bindTexture(gl.TEXTURE_2D, framebuffer3.texture);
        // gl.uniform1i(marchLoc, 1); 
      
        gl.uniform2fv(resLoc, [w, h]);
        gl.bindTexture(gl.TEXTURE_2D, framebuffer1.texture);
        gl.uniform1i(texLoc, 0); 
      
        gl.uniform1f( frameLoc, i )
        gl.uniform1f( maxfLoc, maxf )
        
        // gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.drawArrays(gl.TRIANGLES, 0, (tile as any).length / 2);
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        // const status = gl.clientWaitSync(fence, 0, 0);

        function checkFence() {
            const status = gl.clientWaitSync(fence!, 0, 0);

            if (status === gl.TIMEOUT_EXPIRED) {
                requestAnimationFrame(checkFence);
                return;
            } else {
        // console.log( gl.isSync( fence ) )

                let err = gl.getError();
                if (err !== gl.NO_ERROR) {
                    console.log("GL error:", err.toString(16));
                }

                // gl.bindFramebuffer(gl.FRAMEBUFFER, null)
            
                const temp = framebuffer1;
                framebuffer1 = framebuffer2;
                framebuffer2 = temp;
            
                // }
        
                requestAnimationFrame(() => compute(i + 1, maxf))
                return
            }
        }

        checkFence()


      }
  
      compute( 1, maxf )
  
    //   let elapsed = (Date.now() - time)
    //   let eta = elapsed / 1000
    //   console.log( "done with tile: " + idx + " in: " + eta.toFixed(2) )
  
    } )
    yield framebuffer2;
  }
} as () => {}



(async () => {
  let i = 0
  for await (let fbo of tiles)  {
    i ++
    gl.viewport(0, 0, w, h);
      
    gl.useProgram( pass )
    
    // gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, framebuffer3.texture);
    gl.uniform1i(pass_texLoc, 0);  
    
    gl.uniform2fv(pass_resLoc, [w, h]);
    
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    
    // gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.drawArrays(gl.TRIANGLES, 0, tiles.flat().length);
    
    
    // if ( i >= 3 ) break;
  }
})()