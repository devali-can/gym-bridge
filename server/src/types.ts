export type Role = 'PLATFORM_ADMIN' | 'GYM_ADMIN' | 'TRAINER' | 'MEMBER';
export type MembershipStatus = 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';
export type ClassStatus = 'OPEN' | 'CLOSED';
export type BookingStatus = 'CONFIRMED' | 'WAITLISTED' | 'CANCELLED';
export type EligibilityReason = 'NO_ACTIVE_MEMBERSHIP' | 'CLASS_CLOSED' | 'DUPLICATE_ACTIVE_BOOKING';
export type ErrorCode = 'VALIDATION' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'NOT_ELIGIBLE' | 'INTERNAL';
export interface AuthContext { userId: string; role: Role; gymId: string | null }
export interface Gym { gymId: string; name: string; servicePlan: string }
export interface User { userId: string; gymId: string | null; name: string; email: string; role: Role; assignedTrainerId: string | null }
export interface Membership { membershipId: string; gymId: string; memberId: string; package: string; startDate: string; endDate: string; status: MembershipStatus }
export interface Payment { paymentId: string; gymId: string; membershipId: string; amount: number; paidAt: string; method: string }
export interface GroupClass { classId: string; gymId: string; trainerId: string; name: string; startTime: string; capacity: number; status: ClassStatus }
export interface ClassWithCounts extends GroupClass { confirmedCount: number; waitlistCount: number }
export interface Booking { bookingId: string; gymId: string; classId: string; memberId: string; status: BookingStatus; createdAt: string; queuedAt: string | null }
export interface Exercise { exerciseId: string; gymId: string | null; name: string }
export interface PlanExercise { exerciseId: string; exerciseName: string; position: number; targetSets: number; targetReps: number }
export interface TrainingPlan { planId: string; gymId: string; memberId: string; trainerId: string; version: number; startDate: string; isCurrent: boolean; exercises: PlanExercise[] }
export interface WorkoutLog { logId: string; gymId: string; memberId: string; exerciseId: string; recordedAt: string; setNumber: number; repetitions: number; load: number }
