// Thin C ABI for the upstream two-level TSID HQP solver, not a dynamics engine.
// C contiguous arrays have (m,n), (m,), (k,n), (k,), (k,), (l,n), (l,), (n,).
#include <tsid/solvers/solver-HQP-eiquadprog-fast.hpp>
#include <tsid/math/constraint-equality.hpp>
#include <tsid/math/constraint-inequality.hpp>
#if defined(_WIN32)
#define API __declspec(dllexport)
#else
#define API __attribute__((visibility("default")))
#endif
extern "C" API int solve(int n,int m,int k,int l,const double* A,const double* b,
  const double* C,const double* lo,const double* hi,const double* T,const double* r,double* result){
  using namespace tsid::solvers;
  using namespace tsid::math;
  using Row=Eigen::Matrix<double,Eigen::Dynamic,Eigen::Dynamic,Eigen::RowMajor>;
  using Mat=Eigen::Map<const Row>;
  using Vec=Eigen::Map<const Eigen::VectorXd>;
  try {
    HQPData problem(2);
    problem[0].emplace_back(1.,std::make_shared<ConstraintEquality>("base",
      Matrix(Mat(A,m,n)),Vec(b,m)));
    problem[0].emplace_back(1.,std::make_shared<ConstraintInequality>("limits",
      Matrix(Mat(C,k,n)),Vec(lo,k),Vec(hi,k)));
    problem[1].emplace_back(1.,std::make_shared<ConstraintEquality>("tasks",
      Matrix(Mat(T,l,n)),Vec(r,l)));
    SolverHQuadProgFast solver("torque-lab");
    const auto& out=solver.solve(problem);
    if(out.status==HQP_STATUS_OPTIMAL) Eigen::Map<Vector>(result,n)=out.x;
    return static_cast<int>(out.status);
  }catch(...){return -2;}
}
