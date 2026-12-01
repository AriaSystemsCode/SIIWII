import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { SpreadsheetBrowseComponent } from './components/spreadsheet-browse/spreadsheet-browse.component';





const routes: Routes = [


      { path: 'my-spreadsheets', component: SpreadsheetBrowseComponent, },
    //   { path: 'dashboard-details/:id', component: DashboardDetailComponent, },
    //   { path: 'dashboard-edit/:id', component: CreateOrEditSpreadsheetComponent, },
    //   { path: 'dashboard-edit', component: CreateOrEditSpreadsheetComponent, },

  
];


@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class SpreadsheetRoutingModule { }
