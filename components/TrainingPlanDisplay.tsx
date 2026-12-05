import React from 'react';
import { TrainingPlan, TrainingWeek, TrainingDay } from '../types';
import { CalendarIcon, ActivityIcon, DumbbellIcon } from './Icons';

interface TrainingPlanDisplayProps {
  plan: TrainingPlan;
  onBack: () => void;
}

export const TrainingPlanDisplay: React.FC<TrainingPlanDisplayProps> = ({ plan, onBack }) => {
  return (
    <div className="space-y-8 animate-fade-in max-w-5xl mx-auto">
      <button 
        onClick={onBack}
        className="flex items-center gap-2 text-gray-400 hover:text-hyrox-yellow transition-colors font-mono text-sm uppercase tracking-wide mb-4"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
        Zurück zum Planer
      </button>

      <div className="bg-hyrox-gray border border-gray-800 rounded-xl p-8 shadow-2xl">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-display font-bold text-white uppercase tracking-wider mb-4">{plan.title}</h2>
          <p className="text-gray-400 max-w-2xl mx-auto text-lg">{plan.description}</p>
          <div className="flex items-center justify-center gap-6 mt-6">
            <div className="flex items-center gap-2 text-hyrox-yellow bg-yellow-900/20 px-4 py-2 rounded-full border border-yellow-900/50">
              <CalendarIcon className="w-5 h-5" />
              <span className="font-bold">{plan.weeks.length} Wochen</span>
            </div>
          </div>
        </div>

        <div className="space-y-12">
          {plan.weeks.map((week, weekIdx) => (
            <div key={weekIdx} className="bg-black/50 border border-gray-800 rounded-xl overflow-hidden">
              <div className="bg-gray-900 px-6 py-4 border-b border-gray-800 flex items-center justify-between">
                <h3 className="text-xl font-bold text-white uppercase tracking-wider">
                  Woche {week.weekNumber}: <span className="text-hyrox-yellow">{week.focus}</span>
                </h3>
              </div>
              <div className="p-6 grid gap-6">
                {week.days.map((day, dayIdx) => (
                  <div key={dayIdx} className="bg-hyrox-gray border border-gray-800 rounded-lg p-5 flex flex-col md:flex-row gap-6">
                    <div className="md:w-1/4 flex-shrink-0 border-b md:border-b-0 md:border-r border-gray-800 pb-4 md:pb-0 md:pr-6">
                      <div className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-1">Tag {day.dayNumber}</div>
                      <div className="text-lg font-bold text-white">{day.type}</div>
                      {day.isRestDay && (
                        <div className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-blue-400 bg-blue-900/20 px-2 py-1 rounded uppercase tracking-wider">
                          <ActivityIcon className="w-3 h-3" /> Rest / Recovery
                        </div>
                      )}
                    </div>
                    <div className="md:w-3/4">
                      {day.isRestDay ? (
                        <p className="text-gray-400 italic">{day.description}</p>
                      ) : (
                        <div className="space-y-4">
                          <p className="text-gray-300">{day.description}</p>
                          {day.workoutSummary && (
                            <div className="bg-black/50 p-4 rounded border border-gray-800">
                              <h4 className="text-sm font-bold text-hyrox-yellow uppercase tracking-widest mb-2 flex items-center gap-2">
                                <DumbbellIcon className="w-4 h-4" /> Workout Summary
                              </h4>
                              <p className="text-gray-400 text-sm whitespace-pre-wrap">{day.workoutSummary}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
