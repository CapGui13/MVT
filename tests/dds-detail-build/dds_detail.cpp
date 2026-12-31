/* Local DDS mid-trick wrapper using pinned upstream 70e33a4b.
 * Reuses upstream's equal-card expansion and single-thread context.
 */
#include "web/dds_web_wasm.cpp"
extern "C" EMSCRIPTEN_KEEPALIVE
int mvt_dds_solve_position(const int* masks,int trump,int leader,const int* trick,int count,int* out) {
 if(!masks||!trick||!out||trump<0||trump>4||leader<0||leader>3||count<0||count>3)return RETURN_UNKNOWN_FAULT;
 Deal dl{};dl.trump=trump;dl.first=leader;
 unsigned unionSuit[4]{};int lengths[4]{};
 for(int h=0;h<4;h++)for(int s=0;s<4;s++){int v=masks[h*4+s];if(v<0||v>8191||(unionSuit[s]&v))return RETURN_UNKNOWN_FAULT;unionSuit[s]|=v;dl.remainCards[h][s]=static_cast<unsigned>(v)<<2;for(unsigned x=v;x;x&=x-1)lengths[h]++;}
 for(int j=0;j<count;j++){int s=trick[j*2],r=trick[j*2+1];if(s<0||s>3||r<0||r>12||(unionSuit[s]&(1u<<r)))return RETURN_UNKNOWN_FAULT;unionSuit[s]|=1u<<r;dl.currentTrickSuit[j]=s;dl.currentTrickRank[j]=r+2;lengths[(leader+j)%4]++;}
 if(lengths[0]<1||lengths[0]>13||lengths[1]!=lengths[0]||lengths[2]!=lengths[0]||lengths[3]!=lengths[0])return RETURN_UNKNOWN_FAULT;
 SolverContext& ctx=web_leads_context();/* mode 1 handles deal and trump transitions; one isolated module per position. */
 FutureTricks fut{};
 int res=solve_board(ctx,dl,-1,3,1,&fut);if(res!=RETURN_NO_FAULT)return res;
 write_expanded_leads(fut,out);return RETURN_NO_FAULT;
}
