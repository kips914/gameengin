#pragma once
#include <algorithm>
#include <vector>

struct AstraGlassItem { int index; double distanceSquared; };
// Preserve authoring order for equidistant surfaces.
inline void astraSortGlass(std::vector<AstraGlassItem>& items) {
    std::stable_sort(items.begin(),items.end(),[](const AstraGlassItem& a,const AstraGlassItem& b){return a.distanceSquared>b.distanceSquared;});
}
