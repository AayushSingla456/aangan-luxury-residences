#define NOMINMAX
#include <windows.h>
#include <gdiplus.h>
#include <io.h>
#include <fcntl.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>
#include <stdexcept>
#include <immintrin.h>

constexpr int W=1280, H=720, taps=8;
using Pixel = float __attribute__((vector_size(16)));
using Plane = std::vector<Pixel>;
struct Move {
    int id;
    double zoom0, zoom1, x0, x1, y0, y1;
};

struct Still {
    int w, h;
    Plane data;
    explicit Still(int id) {
        auto path = L"../.impeccable/p"+std::to_wstring(id)+L".jpg";
        Gdiplus::Bitmap photo(path.c_str());
        w=photo.GetWidth(); h=photo.GetHeight();
        if (w!=1600 || h<H) throw std::runtime_error("Unexpected image size");
        Gdiplus::Rect area(0,0,w,h);
        Gdiplus::BitmapData bits{};
        if (photo.LockBits(&area,Gdiplus::ImageLockModeRead,PixelFormat32bppARGB,&bits)!=Gdiplus::Ok)
            throw std::runtime_error("Cannot read picture");
        data.resize(w*h);
        // Soft toe, warm whites and a restrained blue bias in the shadows.
        for (int y=0; y<h; ++y) {
            auto row=(unsigned char*)bits.Scan0+y*bits.Stride;
            for (int x=0; x<w; ++x) {
                auto p=row+x*4;
                float r=p[2], g=p[1], b=p[0];
                float l=.2126f*r+.7152f*g+.0722f*b, u=l/255.f;
                float tone=4.f+.968f*l + 27.f*u*(1-u)*(2*u-1);
                data[y*w+x]=Pixel{tone+.922f*(r-l)+3*u-1, tone+.926f*(g-l)+.4f,
                                    tone+.918f*(b-l)+3-6*u, 0};
            }
        }
        photo.UnlockBits(&bits);
    }
};

// Continuous phase, scale-dependent Lanczos kernel. Include the pixel centre
// offset on both grids so the centre of expansion cannot drift during zooms.
struct Kernel { int first; float weights[taps]; };
double sinc(double x) {
    x*=3.141592653589793;
    return std::abs(x)<1e-9 ? 1. : std::sin(x)/x;
}
void build(Kernel *out, int count, int size, double centre, double step) {
    const double radius=std::max(1.,step);
    for (int i=0; i<count; ++i) {
        double pos=centre+(i+.5-count*.5)*step-.5;
        auto &k=out[i];
        k.first=std::clamp(int(std::floor(pos))-3,0,size-taps);
        double sum=0;
        for(int j=0; j<taps; ++j) {
            double d=(pos-k.first-j)/radius;
            k.weights[j]=std::abs(d)<3 ? sinc(d)*sinc(d/3) : 0;
            sum+=k.weights[j];
        }
        for(float &weight:k.weights) weight/=sum;
    }
}
double mix(double a,double b,double t) {return a+(b-a)*t;}

void sample(const Still &photo, const Move &m, double t, Plane &dest) {
    // Gentle velocity changes, with motion continuing through each dissolve.
    t=t-.26*std::sin(6.283185307*t)/6.283185307;
    double step=std::min(double(photo.w)/W,double(photo.h)/H)/mix(m.zoom0,m.zoom1,t);
    double cx=photo.w*mix(m.x0,m.x1,t), cy=photo.h*mix(m.y0,m.y1,t);
    if (cx<W*.5*step || photo.w-cx<W*.5*step || cy<H*.5*step || photo.h-cy<H*.5*step)
        throw std::runtime_error("Camera outside image");
    Kernel xs[W],ys[H];
    build(xs,W,photo.w,cx,step);
    build(ys,H,photo.h,cy,step);
    int top=ys[0].first, bottom=ys[H-1].first+taps;
    static Plane temp(W*(900+taps));
    #pragma omp parallel num_threads(4)
    {
        #pragma omp for
        for(int y=top; y<bottom; ++y) {
            auto row=photo.data.data()+y*photo.w;
            auto output=temp.data()+(y-top)*W;
            for(int x=0;x<W;++x) {
                auto &k=xs[x];
                Pixel v{};
                for(int j=0;j<taps;++j) v+=row[k.first+j]*k.weights[j];
                output[x]=v;
            }
        }
        #pragma omp for
        for(int y=0;y<H;++y) {
            auto &k=ys[y];
            auto row=temp.data()+(k.first-top)*W;
            for(int x=0;x<W;++x) {
                Pixel v{};
                for(int j=0;j<taps;++j) v+=row[j*W+x]*k.weights[j];
                dest[y*W+x]=v;
            }
        }
    }
}

void output(const Plane &a,const Plane &b,float fade) {
    static std::vector<unsigned> bytes(W*H);
    #pragma omp parallel for num_threads(4)
    for (int i=0; i<W*H; ++i) {
        Pixel v=fade==0 ? a[i] : a[i]+(b[i]-a[i])*fade;
        auto q=_mm_cvtps_epi32(v);
        auto s=_mm_packs_epi32(q,q);
        bytes[i]=_mm_cvtsi128_si32(_mm_packus_epi16(s,s));
    }
    if (fwrite(bytes.data(),4,W*H,stdout)!=W*H) throw std::runtime_error("Pipe closed");
}

int main(int argc,char **argv) {
    if (argc!=3) return 1;
    const int length=std::stoi(argv[1]), fade=std::stoi(argv[2]), stride=length-fade;
    std::vector<Move> shots;
    Move m;
    while(scanf("%d %lf %lf %lf %lf %lf %lf",&m.id,&m.zoom0,&m.zoom1,&m.x0,&m.x1,&m.y0,&m.y1)==7)
        shots.push_back(m);
    if(shots.empty() || stride<=fade) return 1;
    _setmode(_fileno(stdout), _O_BINARY);
    Gdiplus::GdiplusStartupInput init;
    ULONG_PTR token;
    if(Gdiplus::GdiplusStartup(&token,&init,nullptr)!=Gdiplus::Ok) return 1;
    Plane a(W*H),b(W*H);
    Still current(shots[0].id);
    for(size_t i=0; i<shots.size(); ++i) {
        fprintf(stderr,"Tracking p%d\n",shots[i].id);
        bool last=i+1==shots.size();
        for(int j=i?fade:0;j<(last?length:stride);++j) {
            sample(current,shots[i],double(j)/(length-1),a);
            output(a,b,0);
        }
        if(last) break;
        Still next(shots[i+1].id);
        for(int j=0;j<fade;++j) {
            sample(current,shots[i],double(stride+j)/(length-1),a);
            sample(next,shots[i+1],double(j)/(length-1),b);
            float u=float(j+1)/(fade+1);
            output(a,b,u*u*(3-2*u));
        }
        current=std::move(next);
    }
    Gdiplus::GdiplusShutdown(token);
    return fflush(stdout)!=0;
}
